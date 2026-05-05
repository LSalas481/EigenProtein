from sklearn.decomposition import PCA
from sklearn.cluster import KMeans, BisectingKMeans
import numpy as np
from src.domain.interfaces import IDimensionalityReduction, IClustering

class PCAStrategy(IDimensionalityReduction):
    def __init__(self, n_components: int = 2, random_state: int = 42):
        self.pca = PCA(n_components=n_components, random_state=random_state)

    def reduce(self, data: np.ndarray) -> np.ndarray:
        return self.pca.fit_transform(data)

class KMeansStrategy(IClustering):
    def __init__(self, n_clusters: int, random_state: int = 42, n_init: int = 10):
        self.kmeans = KMeans(n_clusters=n_clusters, random_state=random_state, n_init=n_init)
        self.centroids = None

    def cluster(self, data: np.ndarray) -> np.ndarray:
        labels = self.kmeans.fit_predict(data)
        self.centroids = self.kmeans.cluster_centers_
        return labels

class BisectingKMeansStrategy(IClustering):
    def __init__(self, n_clusters: int, random_state: int = 42):
        self.kmeans = BisectingKMeans(n_clusters=n_clusters, random_state=random_state)
        self.centroids = None

    def cluster(self, data: np.ndarray) -> np.ndarray:
        labels = self.kmeans.fit_predict(data)
        self.centroids = self.kmeans.cluster_centers_
        return labels
