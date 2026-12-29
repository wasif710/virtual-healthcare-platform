import { useAuth } from '../../hooks/useAuth.js';
import { useReport } from '../../hooks/useReport.js';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { apiRequest } from '../../api/apiClient.js';

import '../../styles/consultations.css';
import '../../styles/wellness.css';

const categories = {
  nutrition: 'Nutrition',
  exercise: 'Exercise',
  sleep: 'Sleep',
  'mental-wellbeing': 'Mental wellbeing',
  'preventive-care': 'Preventive care',
  general: 'General wellness',
};

const emptyForm = {
  title: '',
  summary: '',
  body: '',
  category: 'general',
  sourceTitle: '',
  sourceUrl: '',
  status: 'draft',
};

function dateLabel(value) {
  if (!value) return 'Not recorded';

  return new Intl.DateTimeFormat('en-PK', {
    dateStyle: 'medium',
    timeZone: 'Asia/Karachi',
  }).format(new Date(value));
}

function ArticleDate({ article }) {
  const date = article.editionDate || article.publishedAt;
  if (!date) return null;
  return <time dateTime={date}>{article.editionDate ? 'Edition' : 'Published'} {dateLabel(date)}</time>;
}

function ErrorMessage({ message }) {
  return message
    ? <p className="alert alert-danger" role="alert">{message}</p>
    : null;
}

function ArticleEditor({ article, onSaved }) {
  const [form, setForm] = useState(() => (
    article
      ? {
          title: article.title,
          summary: article.summary,
          body: article.body,
          category: article.category,
          sourceTitle: article.sourceTitle,
          sourceUrl: article.sourceUrl,
          status: article.status,
        }
      : { ...emptyForm }
  ));

  const [creationKey] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');

  const lock = useRef(false);

  function change(name, value) {
    setForm((previous) => ({ ...previous, [name]: value }));
    setReviewed(false);
  }

  async function submit(event) {
    event.preventDefault();

    if (lock.current || blocked) return;

    const content = {
      title: form.title.trim(),
      summary: form.summary.trim(),
      body: form.body.trim(),
      category: form.category,
      sourceTitle: form.sourceTitle.trim(),
      sourceUrl: form.sourceUrl.trim(),
    };

    if (
      content.title.length < 5 ||
      content.summary.length < 20 ||
      content.body.length < 100
    ) {
      setError(
        'Title needs 5 characters, summary 20, and article body 100.',
      );
      return;
    }

    if (
      article &&
      form.status === 'published' &&
      (!reviewed || content.sourceTitle.length < 3 || !content.sourceUrl)
    ) {
      setError('Add a reference title/URL and confirm the editorial review.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');

    try {
      const data = await apiRequest(
        article ? `/wellness/${article.id}` : '/wellness',
        {
          method: article ? 'PUT' : 'POST',
          body: article
            ? {
                ...content,
                version: article.version,
                status: form.status,
                reviewConfirmed: reviewed,
              }
            : {
                ...content,
                creationKey,
              },
        },
      );

      onSaved(data.article);
    } catch (requestError) {
      setError(requestError.message);

      if (requestError.status === 409) {
        setBlocked(true);
      } else if (!requestError.status || requestError.status >= 500) {
        if (article) {
          setBlocked(true);
        } else {
          setUncertain(true);
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="wellness-editor">
    <form onSubmit={submit} className="consult-card">
      <h2 className="h4">
        {article ? 'Edit article' : 'Create article draft'}
      </h2>

      <ErrorMessage message={error} />

      {blocked && (
        <p className="alert alert-warning">
          Return to the list and reopen this article before another save.
          Copy any unsaved text you want to keep.
        </p>
      )}

      {uncertain && (
        <p className="alert alert-warning">
          The response was uncertain. Retry the same draft below.
          Keep this page open until the result is confirmed.
        </p>
      )}

      <fieldset disabled={busy || blocked || uncertain}>
        <label className="form-label d-block mb-3">
          Article title
          <input
            className="form-control mt-1"
            required
            minLength={5}
            maxLength={160}
            value={form.title}
            onChange={(event) => change('title', event.target.value)}
          />
        </label>

        <label className="form-label d-block mb-3">
          Category
          <select
            className="form-select mt-1"
            value={form.category}
            onChange={(event) => change('category', event.target.value)}
          >
            {Object.entries(categories).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="form-label d-block mb-3">
          Short summary
          <textarea
            className="form-control mt-1"
            rows={3}
            required
            minLength={20}
            maxLength={500}
            value={form.summary}
            onChange={(event) => change('summary', event.target.value)}
          />
        </label>

        <label className="form-label d-block mb-3">
          Article body — plain text
          <textarea
            className="form-control mt-1"
            rows={12}
            required
            minLength={100}
            maxLength={20000}
            value={form.body}
            onChange={(event) => change('body', event.target.value)}
          />
        </label>

        <label className="form-label d-block mb-3">
          Reference title
          <input
            className="form-control mt-1"
            maxLength={200}
            value={form.sourceTitle}
            onChange={(event) => change('sourceTitle', event.target.value)}
          />
        </label>

        <label className="form-label d-block mb-3">
          Reference URL — HTTPS
          <input
            className="form-control mt-1"
            type="url"
            maxLength={2000}
            placeholder="https://..."
            value={form.sourceUrl}
            onChange={(event) => change('sourceUrl', event.target.value)}
          />
        </label>

        {article ? (
          <>
            <label className="form-label d-block mb-3">
              Visibility
              <select
                className="form-select mt-1"
                value={form.status}
                onChange={(event) => change('status', event.target.value)}
              >
                <option value="draft">
                  Draft — hidden from readers
                </option>
                <option value="published">
                  Published — visible to readers
                </option>
              </select>
            </label>

            {form.status === 'published' && (
              <label className="form-check mb-3">
                <input
                  className="form-check-input"
                  type="checkbox"
                  required
                  checked={reviewed}
                  onChange={(event) => setReviewed(event.target.checked)}
                />
                <span className="form-check-label">
                  I reviewed this version and its reference for publication.
                  This records an editorial review, not a medical certification.
                </span>
              </label>
            )}
          </>
        ) : (
          <p className="small text-secondary">
            New articles are saved as drafts first.
          </p>
        )}
      </fieldset>

      <button
        type="submit"
        className="vh-button vh-button--primary"
        disabled={busy || blocked}
      >
        {busy
          ? 'Saving…'
          : uncertain
            ? 'Retry same draft'
            : article
              ? form.status === 'published' ? 'Publish article' : article.status === 'published' ? 'Unpublish article' : 'Save draft'
              : 'Create draft'}
      </button>
      <button type="button" className="btn btn-outline-secondary ms-2" aria-expanded={preview} onClick={() => setPreview(!preview)}>
        {preview ? 'Close preview' : 'Preview article'}
      </button>
    </form>
    {preview && <section aria-label="Reader preview"><h2 className="h5">Reader preview</h2><ArticleContent article={form} /></section>}
    </div>
  );
}

function ArticleDetail({ id, scope, onSaved, bookmark, onBookmark }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    article: null,
  });

  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await apiRequest(
          `/wellness/${id}?scope=${scope}`,
          { signal: controller.signal },
        );

        if (!controller.signal.aborted) {
          setState({
            loading: false,
            error: '',
            article: data.article,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            loading: false,
            error: error.message,
            article: null,
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [id, scope, reload]);

  if (state.loading) {
    return <p role="status">Loading article…</p>;
  }

  if (state.error) {
    return (
      <section className="consult-card">
        <ErrorMessage message={state.error} />

        <button
          type="button"
          className="btn btn-outline-secondary"
          onClick={() => {
            setState({
              loading: true,
              error: '',
              article: null,
            });
            setReload((value) => value + 1);
          }}
        >
          Try again
        </button>
      </section>
    );
  }

  const article = state.article;

  if (scope === 'admin') {
    return (
      <ArticleEditor
        key={`${article.id}-${article.version}`}
        article={article}
        onSaved={onSaved}
      />
    );
  }

  return (
    <ArticleContent article={article}>
      <button className="btn btn-outline-secondary" type="button" aria-pressed={Boolean(bookmark)} onClick={() => onBookmark(article)}>{bookmark ? 'Remove saved article' : 'Save for later'}</button>
      <RelatedArticles category={article.category} id={id} />
    </ArticleContent>
  );
}

function ArticleContent({ article, children }) {
  let source;
  try {
    const url = new URL(article.sourceUrl);
    if (url.protocol === 'https:' && !url.username && !url.password) source = url.href;
  } catch { /* Show the reference once it is a valid HTTPS URL. */ }

  return <article className="consult-card wellness-reading">
    <p className="account-page__eyebrow">{categories[article.category]}</p>
    <h2>{article.title || 'Untitled article'}</h2>
    {(article.editionDate || article.publishedAt) && <p className="text-secondary"><ArticleDate article={article} /></p>}
    <p className="wellness-summary">{article.summary}</p>
    <div className="consult-prose wellness-body">{article.body}</div>
    {source && <p className="wellness-reference"><a href={source} target="_blank" rel="noreferrer">{article.sourceTitle || 'Article reference'}</a></p>}
    {children}
  </article>;
}

function ArticleList({ scope, query, onPage, onOpen, onCounts }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    articles: [],
    pages: 1,
    total: 0,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const params = new URLSearchParams({
          scope,
          category: query.category,
          status: query.status,
          q: query.q,
          page: String(query.page),
        });

        const data = await apiRequest(`/wellness?${params}`, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (data.counts) onCounts(data.counts);
        const pages = Math.max(1, data.pagination.totalPages);

        if (query.page > pages) {
          onPage(pages);
          return;
        }

        setState({
          loading: false,
          error: '',
          articles: data.articles,
          pages,
          total: data.pagination.total,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            loading: false,
            error: error.message,
            articles: [],
            pages: 1,
            total: 0,
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [scope, query, onPage, onCounts]);

  if (state.loading) {
    return <p role="status">Loading articles…</p>;
  }

  if (state.error) {
    return <ErrorMessage message={state.error} />;
  }

  return (
    <>
      <p className="text-secondary">
        {state.total} article(s)
      </p>

      {state.articles.length === 0 && (
        <p className="consult-note">
          No matching articles. Try another search or category.
        </p>
      )}

      {scope === 'admin' ? (
        <ul className="wellness-admin-list">
          {state.articles.map((article) => (
            <li key={article.id}>
              <button type="button" className="wellness-admin-row" onClick={() => onOpen(article.id)}>
                <strong>{article.title}</strong>
                <span>{categories[article.category]}</span>
                <span className="wellness-status" data-status={article.status}>{article.status === 'published' ? 'Published' : 'Draft'}</span>
                <span>Updated {dateLabel(article.updatedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="wellness-reader-grid">
          {state.articles.map((article) => (
            <article key={article.id}>
              <p className="account-page__eyebrow">{categories[article.category]}</p>
              <h2>{article.title}</h2>
              <p>{article.summary}</p>
              <ArticleDate article={article} />
              <Link to={'?article=' + article.id} className="vh-button vh-button--outline">Read article<span className="visually-hidden">: {article.title}</span></Link>
            </article>
          ))}
        </div>
      )}

      {state.pages > 1 && (
        <nav
          className="consult-pagination"
          aria-label="Article pages"
        >
          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={query.page <= 1}
            onClick={() => onPage(query.page - 1)}
          >
            Previous
          </button>

          <span>
            Page {query.page} of {state.pages}
          </span>

          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={query.page >= state.pages}
            onClick={() => onPage(query.page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </>
  );
}

function RelatedArticles({ category, id }) {
  const { data } = useReport('/wellness?' + new URLSearchParams({ category }));
  const related = data?.articles.filter((article) => article.id !== id).slice(0, 3);
  if (!related?.length) return null;
  return <section className="mt-3"><h3 className="h6">Related reading</h3><ul>
    {related.map((article) => <li key={article.id}><Link to={'?article=' + article.id}>{article.title}</Link></li>)}
  </ul></section>;
}

export default function WellnessPage(props) {
  const { user } = useAuth();
  return <WellnessWorkspace key={user?.id} storageKey={'vph.wellness.saved.' + user?.id} {...props} />;
}

function WellnessWorkspace({ scope = 'reader', storageKey }) {
  const [bookmarks, setBookmarks] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
    catch { return {}; }
  });
  const [showSaved, setShowSaved] = useState(false);
  function toggleBookmark(article) {
    const next = { ...bookmarks };
    if (next[article.id]) delete next[article.id];
    else next[article.id] = article.title;
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { /* In-memory bookmarks still work while the page is open. */ }
    setBookmarks(next);
  }
  const [filters, setFilters] = useState({ q: '', category: 'all', status: 'all', page: 1 });
  const [counts, setCounts] = useState(null);
  const search = useDeferredValue(filters.q);
  const { category, status, page } = filters;
  const query = useMemo(() => ({ q: search.trim(), category, status, page }), [search, category, status, page]);
  function changeFilter(name, value) {
    setFilters((previous) => ({ ...previous, [name]: value, page: 1 }));
  }

  const [selectedAdmin, setSelectedAdmin] = useState(null);
  const [params, setParams] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');

  const isAdmin = scope === 'admin';
  const articleId = params.get('article');
  const selected = isAdmin ? selectedAdmin : /^[a-f0-9]{24}$/.test(articleId ?? '') ? articleId : null;

  const title = isAdmin
    ? 'Wellness article management'
    : 'Health & Wellness';

  useEffect(() => {
    document.title = `${title} | Virtual Healthcare`;
  }, [title]);

  // Stable callback without reading a ref during render.
  const onPage = useCallback((page) => {
    setFilters((previous) => ({ ...previous, page }));
  }, []);

  function back() {
    if (
      !isAdmin ||
      window.confirm(
        'Return to the list? Unsaved article changes will be discarded.',
      )
    ) {
      if (isAdmin) setSelectedAdmin(null);
      else setParams({}, { replace: true });
      setRevision((value) => value + 1);
      setNotice('');
    }
  }

  function saved(article) {
    setNotice(
      article.status === 'published'
        ? 'Article published.'
        : 'Draft saved. It is hidden from readers.',
    );

    setSelectedAdmin(article.id);
    setRevision((value) => value + 1);
  }

  return (
    <main
      id="main-content"
      className={`account-page wellness-workspace${isAdmin ? ' admin-workspace' : ''}`}
      tabIndex={-1}
      aria-labelledby="wellness-title"
    >
      <div className="vh-container">
        {isAdmin ? <AdminHeader id="wellness-title" title="Wellness & Advisories" description="Create source-backed health articles and preventive-care advisories. Review content before publishing it to readers." /> : (
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">
              {isAdmin ? 'Content management' : 'Health education'}
            </p>

            <h1 id="wellness-title">{title}</h1>
          </div>
        </header>
        )}

        {notice && (
          <p className="alert alert-success" role="status">
            {notice}
          </p>
        )}

        {selected !== null ? (
          <>
            <button
              type="button"
              className="btn btn-outline-secondary mb-3"
              onClick={back}
            >
              Back to articles
            </button>

            {selected === 'new' ? (
              <ArticleEditor onSaved={saved} />
            ) : (
              <ArticleDetail
                key={`${selected}-${revision}`}
                id={selected}
                scope={scope}
                onSaved={saved}
                bookmark={bookmarks[selected]}
                onBookmark={toggleBookmark}
              />
            )}
          </>
        ) : (
          <>
            {isAdmin && (
              <button
                type="button"
                className="vh-button vh-button--primary mb-4"
                onClick={() => {
                  setNotice('');
                  setSelectedAdmin('new');
                }}
              >
                Create article
              </button>
            )}

            {!isAdmin && <section className="consult-card mb-3">
              <button type="button" className="btn btn-outline-secondary" aria-expanded={showSaved} onClick={() => setShowSaved(!showSaved)}>Saved articles</button>
              {showSaved && (Object.keys(bookmarks).length ? <ul className="mt-3">{Object.entries(bookmarks).map(([id, name]) => <li key={id}><Link to={'?article=' + id}>{name}</Link></li>)}</ul> : <p className="mt-3">No saved articles on this browser.</p>)}
            </section>}
            {isAdmin && <div className="wellness-metrics" aria-label="Article visibility">
              {[
                ['all', 'All articles', counts && ((counts.published ?? 0) + (counts.draft ?? 0))],
                ['draft', 'Drafts', counts && (counts.draft ?? 0)],
                ['published', 'Published', counts && (counts.published ?? 0)],
              ].map(([value, label, count]) => (
                <button key={value} type="button" aria-pressed={status === value} onClick={() => changeFilter('status', value)}>
                  <span>{label}</span><strong>{count ?? '—'}</strong>
                </button>
              ))}
            </div>}
            <div className="wellness-filters">
              <label>Search title or summary<input type="search" className="form-control" maxLength={80}
                value={filters.q} onChange={(event) => changeFilter('q', event.target.value)} /></label>
              {isAdmin && <label>Category<select className="form-select" value={category} onChange={(event) => changeFilter('category', event.target.value)}>
                <option value="all">All categories</option>
                {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>}
            </div>
            {!isAdmin && <div className="wellness-topics" aria-label="Wellness topics">
              {Object.entries({ all: 'All topics', ...categories }).map(([value, label]) => (
                <button key={value} type="button" className="btn btn-outline-secondary" aria-pressed={category === value}
                  onClick={() => changeFilter('category', value)}>{label}</button>
              ))}
            </div>}

            <ArticleList
              key={`${revision}-${query.page}-${query.category}-${query.status}-${query.q}`}
              scope={scope}
              query={query}
              onPage={onPage}
              onOpen={setSelectedAdmin}
              onCounts={setCounts}
            />
          </>
        )}
      </div>
    </main>
  );
}
