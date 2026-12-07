"""从执行归档读取实测环境。大序列只精简展示，原始采样留在库中。"""

from datetime import datetime, timezone
from itertools import groupby

from pydantic import ValidationError

from database import db
from shared.contracts.report import FurnaceReportSample, MfcReportSample, ReportEnvironment


_BUCKETS = 1024


def _utc_string(stamp: str) -> str:
    date = datetime.fromisoformat(stamp)
    utc = date.astimezone(timezone.utc) if date.tzinfo else date.replace(tzinfo=timezone.utc)
    return utc.isoformat(timespec="microseconds").replace("+00:00", "Z")


def _stored_samples(values, model):
    # 旧环境快照的数组没有元素契约。没有读数的记录不能用来绘图。
    samples = []
    for value in values if isinstance(values, list) else ():
        try:
            point = model.model_validate(value)
        except ValidationError:
            continue
        if point.timestamp:
            try:
                point.timestamp = _utc_string(point.timestamp)
            except ValueError:
                point.timestamp = None
        samples.append(point)
    return samples


def load_environment(execution_id: str, prior: dict, start: str | None = None, end: str | None = None) -> ReportEnvironment:
    snapshot = ReportEnvironment()
    legacy_furnace = _stored_samples(prior.get("furnaceSamples", prior.get("furnace_samples")), FurnaceReportSample)
    legacy_flows = _stored_samples(prior.get("mfcSamples", prior.get("mfc_samples")), MfcReportSample)
    where = "execution_id = ?"
    args = [execution_id]
    if start and end:
        start, end = _utc_string(start), _utc_string(end)
        where += " AND timestamp BETWEEN ? AND ?"
        args += [start, end]
        def in_step(point):
            return point.timestamp and start <= point.timestamp <= end
        legacy_furnace = [point for point in legacy_furnace if in_step(point)]
        legacy_flows = [point for point in legacy_flows if in_step(point)]
    conn = db.conn
    channels = conn.execute(
        "SELECT address, gas_type, COUNT(*) AS n, MAX(rowid) AS last_row, unixepoch(MIN(timestamp)) AS first, "
        "unixepoch(MAX(timestamp)) AS last FROM execution_environment_samples "
        f"WHERE {where} GROUP BY address, gas_type", args,
    ).fetchall()
    for channel in channels:
        address = channel["address"]
        rows = conn.execute(
            "SELECT timestamp, value, rowid, unixepoch(timestamp) AS seconds FROM execution_environment_samples "
            f"WHERE {where} AND address IS ? AND gas_type IS ? AND rowid <= ? ORDER BY timestamp, rowid",
            [*args, address, channel["gas_type"], channel["last_row"]],
        )
        points = rows
        if channel["n"] > 4 * _BUCKETS:
            points = _representative_points(rows, channel["first"], channel["last"])
        for point in points:
            if address is None:
                snapshot.furnace_samples.append(FurnaceReportSample(timestamp=point["timestamp"], pv=point["value"]))
            else:
                snapshot.mfc_samples.append(MfcReportSample(timestamp=point["timestamp"], address=address, gas_type=channel["gas_type"], flow_sccm=point["value"]))
    if legacy_furnace:
        times = {point.timestamp for point in snapshot.furnace_samples}
        snapshot.furnace_samples.extend(point for point in legacy_furnace if point.timestamp not in times)
        snapshot.furnace_samples.sort(key=lambda point: point.timestamp or "")
    if legacy_flows:
        keys = {(point.address, point.timestamp) for point in snapshot.mfc_samples}
        snapshot.mfc_samples.extend(point for point in legacy_flows if (point.address, point.timestamp) not in keys)
    snapshot.mfc_samples.sort(key=lambda point: point.timestamp or "")
    return snapshot


def _representative_points(rows, first: int, last: int):
    # 按实测时间分桶，保留每桶首尾及极值位置；断采区间不会补点。
    span = last - first + 1
    for _, bucket in groupby(rows, lambda row: (row["seconds"] - first) * _BUCKETS // span):
        start = low = high = end = next(bucket)
        for end in bucket:
            if end["value"] < low["value"]:
                low = end
            if end["value"] > high["value"]:
                high = end
        yield from sorted(dict.fromkeys((start, low, high, end)), key=lambda point: (point["timestamp"], point["rowid"]))
