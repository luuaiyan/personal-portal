const cache = require('./cache');

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 分钟缓存
const ACTIVE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function buildHeaders(token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Personal-Portal-VPS',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchAllActiveStarredRepos(username, headers) {
  const allRepos = [];
  const cutoffTime = Date.now() - ACTIVE_WINDOW_MS;

  for (let page = 1; page <= 5; page++) {
    const url = `https://api.github.com/users/${encodeURIComponent(username)}/starred?sort=updated&direction=desc&per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`GitHub API 请求失败 (${res.status}): ${errText.slice(0, 120)}`);
    }

    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) break;

    let reachedOldRepos = false;
    for (const repo of list) {
      const updatedMs = new Date(repo.updated_at || 0).getTime();
      if (allRepos.length >= 60 && updatedMs < cutoffTime) {
        reachedOldRepos = true;
        break;
      }
      allRepos.push(repo);
    }

    if (reachedOldRepos || list.length < 100) break;
  }

  return allRepos;
}

async function fetchRepoNewestRelease(fullName, headers) {
  const res = await fetch(`https://api.github.com/repos/${fullName}/releases?per_page=3`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;

  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) return null;

  return list.find((item) => !item.draft && item.tag_name) || null;
}

async function fetchStarredReleases({ username, limit = 6, token = '', forceRefresh = false }) {
  if (!username) {
    return { username: '', items: [], cached: false, updated_at: null };
  }

  const cacheKey = `gh_releases_${username}_${limit}`;
  if (!forceRefresh) {
    const cached = cache.get(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  const headers = buildHeaders(token);
  const repos = await fetchAllActiveStarredRepos(username, headers);

  if (repos.length === 0) {
    const emptyRes = { username, items: [], updated_at: Date.now() };
    cache.set(cacheKey, emptyRes, CACHE_TTL_MS);
    return { ...emptyRes, cached: false };
  }

  const releaseItems = [];
  const batchSize = 12;

  for (let i = 0; i < repos.length; i += batchSize) {
    const batch = repos.slice(i, i + batchSize);
    const results = await Promise.allSettled(
      batch.map(async (repo) => {
        const rel = await fetchRepoNewestRelease(repo.full_name, headers);
        if (!rel) return null;

        return {
          repo_name: repo.name,
          full_name: repo.full_name,
          description: repo.description || '',
          repo_url: repo.html_url,
          stars: repo.stargazers_count || 0,
          language: repo.language || '',
          tag_name: rel.tag_name,
          release_name: rel.name || rel.tag_name,
          release_url: rel.html_url,
          published_at: rel.published_at || rel.created_at,
        };
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) releaseItems.push(r.value);
    }
  }

  releaseItems.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

  const finalResult = {
    username,
    items: releaseItems.slice(0, limit),
    updated_at: Date.now(),
  };

  cache.set(cacheKey, finalResult, CACHE_TTL_MS);
  return { ...finalResult, cached: false };
}

module.exports = { fetchStarredReleases };
