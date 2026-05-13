export function initTheme(graph, proteinViewer, signal, rmsdTrack = null) {
    const saved = localStorage.getItem('theme') ?? 'light';
    document.documentElement.setAttribute('data-theme', saved);

    const isDark = saved === 'dark';
    graph.setTheme(isDark);
    proteinViewer.setTheme(isDark);
    if (rmsdTrack && typeof rmsdTrack.setTheme === 'function') {
        rmsdTrack.setTheme(isDark);
    }

    const toggleBtn = document.getElementById('theme-toggle');
    toggleBtn.textContent = isDark ? '☀️ Light' : '🌙 Dark';

    toggleBtn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('theme', next);
        toggleBtn.textContent = next === 'dark' ? '☀️ Light' : '🌙 Dark';
        graph.setTheme(next === 'dark');
        proteinViewer.setTheme(next === 'dark');
        if (rmsdTrack && typeof rmsdTrack.setTheme === 'function') {
            rmsdTrack.setTheme(next === 'dark');
        }
    }, { signal });
}
