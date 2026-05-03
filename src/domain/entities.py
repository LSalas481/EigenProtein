from dataclasses import dataclass

@dataclass
class FrameData:
    frame_id: int
    pc1: float
    pc2: float
    cluster_id: int

@dataclass
class ClusterInfo:
    cluster_id: int
    centroid_pc1: float
    centroid_pc2: float
    note: str = ""
