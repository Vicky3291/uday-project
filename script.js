/**
 * Uday Project - Study Notes App (Supabase edition)
 * -------------------------------------------------
 * Public visitors can read published notes.
 * Only the authenticated admin account can create, edit, rename, publish and delete.
 * Uses your EXISTING Supabase tables (bigint identity IDs) and RLS policies.
 */

import { SUPABASE_CONFIG, isSupabaseConfigured } from './supabase-config.js';

(() => {
  'use strict';

  const C = SUPABASE_CONFIG.columns;
  const T = SUPABASE_CONFIG.team;
  const N = SUPABASE_CONFIG.news;
  let supabase = null;

  async function createSupabaseClient() {
    const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    return mod.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }

  // ---------- Utilities ----------
  const escapeHTML = (str) => {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  /** bigint IDs stay numeric for PostgREST, strings for DOM attributes. */
  const toDbId = (value) => {
    if (value === '' || value === null || value === undefined) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : value;
  };

  const sameId = (a, b) => String(a ?? '') === String(b ?? '');

  const formatDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const formatDateLong = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  };

  const getSubjectLabel = (subjectId, subjects) => {
    const found = subjects.find((s) => sameId(s[C.subjectId], subjectId));
    return found ? found[C.subjectName] : 'General';
  };

  const getNotePublish = (note) => note[C.publish] === true;

  const debounce = (fn, delay = 180) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  };

  // ---------- State ----------
  const state = {
    subjects: [],
    notes: [],
    team: [],
    news: [],
    activeSubjectId: 'all',
    searchQuery: '',
    // Detected from returned rows so optional columns never break your schema.
    publishEnabled: true,
    hasUpdatedAt: true
  };

  const auth = {
    session: null
  };

  const ui = {
    editingNoteId: null,
    editingSubjectId: null,
    editingTeamId: null,
    editingNewsId: null,
    confirmAction: null,
    loadingData: true,
    loadingTeam: true,
    loadingNews: true,
    saving: false,
    newsActionId: null
  };

  // ---------- DOM refs ----------
  const els = {
    sidebar: document.getElementById('sidebar'),
    sidebarOverlay: document.getElementById('sidebarOverlay'),
    menuBtn: document.getElementById('menuBtn'),
    sidebarClose: document.getElementById('sidebarClose'),
    addSubjectBtn: document.getElementById('addSubjectBtn'),
    allNotesBtn: document.getElementById('allNotesBtn'),
    allNotesCount: document.getElementById('allNotesCount'),
    subjectList: document.getElementById('subjectList'),
    authStatus: document.getElementById('authStatus'),
    authStatusText: document.getElementById('authStatusText'),
    authBtn: document.getElementById('authBtn'),
    authBtnLabel: document.getElementById('authBtnLabel'),
    setupNotice: document.getElementById('setupNotice'),
    loadingState: document.getElementById('loadingState'),

    breadcrumbCurrent: document.getElementById('breadcrumbCurrent'),
    searchInput: document.getElementById('searchInput'),
    newNoteBtn: document.getElementById('newNoteBtn'),
    heroNewNoteBtn: document.getElementById('heroNewNoteBtn'),
    heroAddSubjectBtn: document.getElementById('heroAddSubjectBtn'),
    emptyNewNoteBtn: document.getElementById('emptyNewNoteBtn'),

    statNotes: document.getElementById('statNotes'),
    statSubjects: document.getElementById('statSubjects'),
    statRecent: document.getElementById('statRecent'),

    notesHeading: document.getElementById('notesHeading'),
    notesSubheading: document.getElementById('notesSubheading'),
    notesCountPill: document.getElementById('notesCountPill'),
    notesGrid: document.getElementById('notesGrid'),
    emptyState: document.getElementById('emptyState'),

    // Note modal
    noteModal: document.getElementById('noteModal'),
    noteModalBackdrop: document.getElementById('noteModalBackdrop'),
    closeNoteModalBtn: document.getElementById('closeNoteModalBtn'),
    cancelNoteBtn: document.getElementById('cancelNoteBtn'),
    saveNoteBtn: document.getElementById('saveNoteBtn'),
    noteModalEyebrow: document.getElementById('noteModalEyebrow'),
    noteModalTitle: document.getElementById('noteModalTitle'),
    noteTitleInput: document.getElementById('noteTitleInput'),
    noteSubjectSelect: document.getElementById('noteSubjectSelect'),
    noteContentInput: document.getElementById('noteContentInput'),
    charCount: document.getElementById('charCount'),
    noteFormError: document.getElementById('noteFormError'),
    noteModalMeta: document.getElementById('noteModalMeta'),
    publishRow: document.getElementById('publishRow'),
    notePublishInput: document.getElementById('notePublishInput'),

    // Subject modal
    subjectModal: document.getElementById('subjectModal'),
    subjectModalBackdrop: document.getElementById('subjectModalBackdrop'),
    closeSubjectModalBtn: document.getElementById('closeSubjectModalBtn'),
    cancelSubjectBtn: document.getElementById('cancelSubjectBtn'),
    saveSubjectBtn: document.getElementById('saveSubjectBtn'),
    subjectModalEyebrow: document.getElementById('subjectModalEyebrow'),
    subjectModalTitle: document.getElementById('subjectModalTitle'),
    subjectNameInput: document.getElementById('subjectNameInput'),
    subjectFormError: document.getElementById('subjectFormError'),

    // Confirm modal
    confirmModal: document.getElementById('confirmModal'),
    confirmModalBackdrop: document.getElementById('confirmModalBackdrop'),
    closeConfirmModalBtn: document.getElementById('closeConfirmModalBtn'),
    cancelConfirmBtn: document.getElementById('cancelConfirmBtn'),
    confirmActionBtn: document.getElementById('confirmActionBtn'),
    confirmModalTitle: document.getElementById('confirmModalTitle'),
    confirmModalMessage: document.getElementById('confirmModalMessage'),

    // Login modal
    loginModal: document.getElementById('loginModal'),
    loginModalBackdrop: document.getElementById('loginModalBackdrop'),
    closeLoginModalBtn: document.getElementById('closeLoginModalBtn'),
    loginForm: document.getElementById('loginForm'),
    loginEmail: document.getElementById('loginEmail'),
    loginPassword: document.getElementById('loginPassword'),
    loginFormError: document.getElementById('loginFormError'),
    cancelLoginBtn: document.getElementById('cancelLoginBtn'),
    loginSubmitBtn: document.getElementById('loginSubmitBtn'),

    // Team
    addTeamBtn: document.getElementById('addTeamBtn'),
    teamCountPill: document.getElementById('teamCountPill'),
    teamLoadingState: document.getElementById('teamLoadingState'),
    teamGrid: document.getElementById('teamGrid'),
    teamEmptyState: document.getElementById('teamEmptyState'),
    teamModal: document.getElementById('teamModal'),
    teamModalBackdrop: document.getElementById('teamModalBackdrop'),
    closeTeamModalBtn: document.getElementById('closeTeamModalBtn'),
    cancelTeamBtn: document.getElementById('cancelTeamBtn'),
    saveTeamBtn: document.getElementById('saveTeamBtn'),
    teamModalEyebrow: document.getElementById('teamModalEyebrow'),
    teamModalTitle: document.getElementById('teamModalTitle'),
    teamNameInput: document.getElementById('teamNameInput'),
    teamDesignationInput: document.getElementById('teamDesignationInput'),
    teamBioInput: document.getElementById('teamBioInput'),
    teamQualificationsInput: document.getElementById('teamQualificationsInput'),
    teamSkillsInput: document.getElementById('teamSkillsInput'),
    teamPhotoInput: document.getElementById('teamPhotoInput'),
    teamPhotoHint: document.getElementById('teamPhotoHint'),
    teamOrderInput: document.getElementById('teamOrderInput'),
    teamWebsiteInput: document.getElementById('teamWebsiteInput'),
    teamLinkedinInput: document.getElementById('teamLinkedinInput'),
    teamGithubInput: document.getElementById('teamGithubInput'),
    teamXInput: document.getElementById('teamXInput'),
    teamPublishInput: document.getElementById('teamPublishInput'),
    teamFormError: document.getElementById('teamFormError'),
    teamModalMeta: document.getElementById('teamModalMeta'),

    // News
    addNewsBtn: document.getElementById('addNewsBtn'),
    newsCountPill: document.getElementById('newsCountPill'),
    newsLoadingState: document.getElementById('newsLoadingState'),
    newsList: document.getElementById('newsList'),
    newsEmptyState: document.getElementById('newsEmptyState'),
    newsModal: document.getElementById('newsModal'),
    newsModalBackdrop: document.getElementById('newsModalBackdrop'),
    closeNewsModalBtn: document.getElementById('closeNewsModalBtn'),
    cancelNewsBtn: document.getElementById('cancelNewsBtn'),
    saveNewsBtn: document.getElementById('saveNewsBtn'),
    newsModalEyebrow: document.getElementById('newsModalEyebrow'),
    newsModalTitle: document.getElementById('newsModalTitle'),
    newsTitleInput: document.getElementById('newsTitleInput'),
    newsDateInput: document.getElementById('newsDateInput'),
    newsPdfInput: document.getElementById('newsPdfInput'),
    newsPdfHint: document.getElementById('newsPdfHint'),
    newsPublishInput: document.getElementById('newsPublishInput'),
    newsFormError: document.getElementById('newsFormError'),
    newsModalMeta: document.getElementById('newsModalMeta'),

    // Toast
    toastContainer: document.getElementById('toastContainer')
  };

  // ---------- Auth helpers ----------
  function isAdmin() {
    return Boolean(
      supabase &&
      SUPABASE_CONFIG.adminUserId &&
      !SUPABASE_CONFIG.adminUserId.startsWith('YOUR_') &&
      auth.session?.user?.id === SUPABASE_CONFIG.adminUserId
    );
  }

  function requireAdmin() {
    if (isAdmin()) return true;
    showToast('Admin sign-in is required for that action.', 'error');
    openLoginModal();
    return false;
  }

  // ---------- Error handling ----------
  function showSupabaseError(err, fallback = 'Database action failed') {
    const msg = err?.message || String(err || '');
    console.error(`${fallback}:`, err);

    let friendly = `${fallback}. Please try again.`;
    if (/42501|row-level security|permission denied/i.test(msg)) {
      friendly = `${fallback}: your Supabase RLS policies denied this action. Check your admin sign-in and policies.`;
    } else if (/42P01|relation .* does not exist/i.test(msg)) {
      friendly = `${fallback}: the expected table was not found in Supabase.`;
    } else if (/42703|column .* does not exist/i.test(msg)) {
      friendly = `${fallback}: a column name in supabase-config.js does not match your database.`;
    } else if (/invalid api key|invalid jwt|401/i.test(msg)) {
      friendly = `${fallback}: check your Project URL and Publishable key in supabase-config.js.`;
    } else if (/failed to fetch|networkerror|load failed/i.test(msg)) {
      friendly = `${fallback}: could not reach Supabase. Check your connection and Project URL.`;
    }

    showToast(friendly, 'error');
  }

  // ---------- Feature helpers ----------
  function getTeamPublish(item) { return item[T.publish] === true; }
  function getNewsPublish(item) { return item[N.publish] === true; }

  function safeFileExt(name, fallback = 'bin') {
    const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return (m ? m[1] : fallback).replace(/[^a-z0-9]/g, '') || fallback;
  }

  function makeStoragePath(prefix, originalName, fallbackExt) {
    const ext = safeFileExt(originalName, fallbackExt);
    const rand = Math.random().toString(36).slice(2, 10);
    return `${prefix}/${Date.now()}_${rand}.${ext}`;
  }

  function normalizeSocialLinks(raw) {
    if (Array.isArray(raw)) return raw.filter((x) => x && x.url);
    if (typeof raw === 'string') {
      try { const p = JSON.parse(raw); return Array.isArray(p) ? p.filter((x) => x && x.url) : []; } catch { return []; }
    }
    return [];
  }

  function teamPhotoUrl(path) {
    if (!path || !supabase) return '';
    const { data } = supabase.storage.from(T.bucket).getPublicUrl(path);
    return data?.publicUrl || '';
  }

  async function createNewsSignedUrl(path) {
    if (!path || !supabase) throw new Error('Missing PDF path.');
    // Required: use createSignedUrl() for private news-pdfs bucket (never getPublicUrl).
    const { data, error } = await supabase.storage.from(N.bucket).createSignedUrl(path, N.signedUrlSeconds || 3600);
    if (error) throw error;
    return data?.signedUrl || '';
  }

  function formatNewsDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  function todayISODate() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function isValidUrl(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch { return false; }
  }

  function collectSocialLinks() {
    const entries = [
      { label: 'Website', url: els.teamWebsiteInput.value.trim() },
      { label: 'LinkedIn', url: els.teamLinkedinInput.value.trim() },
      { label: 'GitHub', url: els.teamGithubInput.value.trim() },
      { label: 'X', url: els.teamXInput.value.trim() }
    ];
    const links = [];
    for (const item of entries) {
      if (!item.url) continue;
      if (!isValidUrl(item.url)) return { error: `${item.label} link must be a valid URL (starting with http/https).` };
      links.push(item);
    }
    return { links };
  }

  function setSocialInputs(links) {
    const by = (label) => (links.find((l) => (l.label || '').toLowerCase() === label.toLowerCase())?.url) || '';
    els.teamWebsiteInput.value = by('Website');
    els.teamLinkedinInput.value = by('LinkedIn');
    els.teamGithubInput.value = by('GitHub');
    els.teamXInput.value = by('X');
  }

  // ---------- Data loading ----------
  function detectOptionalColumns() {
    if (state.notes.length > 0) {
      const sample = state.notes[0];
      state.publishEnabled = Object.prototype.hasOwnProperty.call(sample, C.publish);
      state.hasUpdatedAt = Object.prototype.hasOwnProperty.call(sample, C.updatedAt);
    }
  }

  async function refreshAll({ showLoading = false } = {}) {
    if (!supabase) return;

    ui.loadingData = showLoading;
    render();

    try {
      // No .order() / explicit column list: works with your existing schema.
      const [subjectsRes, notesRes] = await Promise.all([
        supabase.from(C.subjectsTable).select('*'),
        supabase.from(C.notesTable).select('*')
      ]);

      if (subjectsRes.error) throw subjectsRes.error;
      if (notesRes.error) throw notesRes.error;

      state.subjects = subjectsRes.data ?? [];
      state.notes = notesRes.data ?? [];
      detectOptionalColumns();

      if (
        state.activeSubjectId !== 'all' &&
        !state.subjects.some((s) => sameId(s[C.subjectId], state.activeSubjectId))
      ) {
        state.activeSubjectId = 'all';
      }
    } catch (err) {
      showSupabaseError(err, 'Could not load data');
      state.subjects = [];
      state.notes = [];
    } finally {
      ui.loadingData = false;
      render();
    }
  }

  async function refreshTeam({ showLoading = false } = {}) {
    if (!supabase) return;
    ui.loadingTeam = showLoading;
    renderTeam();
    try {
      const { data, error } = await supabase.from(T.table).select('*');
      if (error) throw error;
      state.team = data ?? [];
    } catch (err) {
      showSupabaseError(err, 'Could not load team members');
      state.team = [];
    } finally {
      ui.loadingTeam = false;
      renderTeam();
    }
  }

  async function refreshNews({ showLoading = false } = {}) {
    if (!supabase) return;
    ui.loadingNews = showLoading;
    renderNews();
    try {
      const { data, error } = await supabase.from(N.table).select('*');
      if (error) throw error;
      state.news = data ?? [];
    } catch (err) {
      showSupabaseError(err, 'Could not load news');
      state.news = [];
    } finally {
      ui.loadingNews = false;
      renderNews();
    }
  }

  async function refreshAllContent({ showLoading = false } = {}) {
    await Promise.all([
      refreshAll({ showLoading }),
      refreshTeam({ showLoading }),
      refreshNews({ showLoading })
    ]);
  }

  // ---------- Rendering ----------
  function getActiveSubject() {
    if (state.activeSubjectId === 'all') return null;
    return state.subjects.find((s) => sameId(s[C.subjectId], state.activeSubjectId)) || null;
  }

  function getVisibleNotes() {
    let notes = [...state.notes];

    // Defence in depth: RLS already limits public reads, but filter here too.
    if (!isAdmin() && state.publishEnabled) {
      notes = notes.filter((n) => getNotePublish(n));
    }

    // Subject filter
    if (state.activeSubjectId !== 'all') {
      notes = notes.filter((n) => sameId(n[C.noteSubjectId], state.activeSubjectId));
    }

    // Search
    const query = state.searchQuery.trim().toLowerCase();
    if (query) {
      notes = notes.filter((n) => {
        const title = String(n[C.noteTitle] || '').toLowerCase();
        const content = String(n[C.noteContent] || '').toLowerCase();
        const subject = getSubjectLabel(n[C.noteSubjectId], state.subjects).toLowerCase();
        return title.includes(query) || content.includes(query) || subject.includes(query);
      });
    }

    // Sort newest first
    notes.sort((a, b) => {
      const da = new Date(a[C.updatedAt] || a[C.createdAt] || 0).getTime();
      const db = new Date(b[C.updatedAt] || b[C.createdAt] || 0).getTime();
      return db - da;
    });

    return notes;
  }

  function renderSubjects() {
    const admin = isAdmin();
    const counts = {};
    state.subjects.forEach((s) => { counts[String(s[C.subjectId])] = 0; });
    state.notes.forEach((n) => {
      const key = String(n[C.noteSubjectId] ?? '');
      if (counts[key] !== undefined) counts[key] += 1;
    });

    els.allNotesCount.textContent = String(state.notes.length);
    els.allNotesBtn.classList.toggle('active', state.activeSubjectId === 'all');

    if (state.subjects.length === 0) {
      els.subjectList.innerHTML = `
        <li class="subject-empty">
          <div style="padding: 14px 10px; font-size: 0.8rem; color: #8a96a8; line-height: 1.6;">
            No subjects in the database yet.
          </div>
        </li>
      `;
      return;
    }

    els.subjectList.innerHTML = state.subjects
      .slice()
      .sort((a, b) => String(a[C.subjectName]).localeCompare(String(b[C.subjectName]), undefined, { sensitivity: 'base' }))
      .map((subject) => {
        const id = String(subject[C.subjectId]);
        const name = String(subject[C.subjectName] ?? '');
        const isActive = state.activeSubjectId === id;
        const count = counts[id] || 0;

        const actions = admin ? `
          <div class="subject-actions">
            <button class="subject-action-btn" data-action="edit-subject" data-subject-id="${escapeHTML(id)}" aria-label="Rename ${escapeHTML(name)}" title="Rename">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
            </button>
            <button class="subject-action-btn delete" data-action="delete-subject" data-subject-id="${escapeHTML(id)}" aria-label="Delete ${escapeHTML(name)}" title="Delete">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
            </button>
          </div>
        ` : '';

        return `
          <li class="subject-list-item" data-subject-id="${escapeHTML(id)}">
            <button class="subject-item ${isActive ? 'active' : ''}" data-action="select-subject" data-subject-id="${escapeHTML(id)}" title="${escapeHTML(name)}">
              <span class="subject-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
              </span>
              <span class="subject-name">${escapeHTML(name)}</span>
              <span class="subject-count">${count}</span>
            </button>
            ${actions}
          </li>
        `;
      })
      .join('');
  }

  function renderStats() {
    els.statNotes.textContent = String(state.notes.length);
    els.statSubjects.textContent = String(state.subjects.length);

    if (state.notes.length === 0) {
      els.statRecent.textContent = '—';
      return;
    }

    const latest = state.notes.reduce((acc, note) => {
      const t = new Date(note[C.updatedAt] || note[C.createdAt] || 0).getTime();
      return t > acc ? t : acc;
    }, 0);

    els.statRecent.textContent = latest ? formatDate(new Date(latest).toISOString()) : '—';
  }

  function renderHeader() {
    const active = getActiveSubject();
    const name = active ? String(active[C.subjectName]) : 'All Notes';
    const query = state.searchQuery.trim();

    els.breadcrumbCurrent.textContent = name;
    els.notesHeading.textContent = query ? 'Search results' : name;

    if (query) {
      const scope = active ? `in "${name}"` : 'in all notes';
      els.notesSubheading.textContent = `Showing matches for "${query}" ${scope}.`;
    } else if (active) {
      els.notesSubheading.textContent = `Notes saved under ${name}.`;
    } else {
      els.notesSubheading.textContent = isAdmin()
        ? 'All your study notes in one place.'
        : 'Published study notes from your admin account.';
    }
  }

  function renderNotes() {
    if (!supabase || ui.loadingData) {
      els.notesGrid.innerHTML = '';
      els.emptyState.classList.remove('show');
      return;
    }

    const admin = isAdmin();
    const notes = getVisibleNotes();
    const totalLabel = notes.length === 1 ? '1 note' : `${notes.length} notes`;
    els.notesCountPill.textContent = totalLabel;

    if (notes.length === 0) {
      els.notesGrid.innerHTML = '';
      els.emptyState.classList.add('show');

      const query = state.searchQuery.trim();
      const active = getActiveSubject();
      const emptyTitle = els.emptyState.querySelector('.empty-title');
      const emptyText = els.emptyState.querySelector('.empty-text');
      const emptyBtn = els.emptyState.querySelector('#emptyNewNoteBtn');

      if (query) {
        emptyTitle.textContent = 'No matching notes';
        emptyText.textContent = 'Try a different search term, or clear the search to see all notes.';
        emptyBtn.textContent = 'Clear search';
        emptyBtn.dataset.action = 'clear-search';
        emptyBtn.hidden = false;
      } else if (!admin) {
        emptyTitle.textContent = 'No published notes yet';
        emptyText.textContent = 'Once your admin account publishes notes, they will appear here.';
        emptyBtn.hidden = true;
      } else if (active) {
        emptyTitle.textContent = `No notes in ${active[C.subjectName]}`;
        emptyText.textContent = 'Create a note for this subject to get started.';
        emptyBtn.textContent = 'Create a note';
        emptyBtn.dataset.action = 'new-note';
        emptyBtn.hidden = false;
      } else {
        emptyTitle.textContent = 'No notes yet';
        emptyText.textContent = 'Create your first note to start building your study collection.';
        emptyBtn.textContent = 'Create a note';
        emptyBtn.dataset.action = 'new-note';
        emptyBtn.hidden = false;
      }

      return;
    }

    els.emptyState.classList.remove('show');
    els.notesGrid.innerHTML = notes.map((note) => {
      const id = String(note[C.noteId]);
      const title = String(note[C.noteTitle] || 'Untitled note');
      const subjectName = getSubjectLabel(note[C.noteSubjectId], state.subjects);
      const content = String(note[C.noteContent] || '');
      const preview = content.trim() ? content : 'No content yet. Open this note to start writing.';
      const date = formatDate(note[C.updatedAt] || note[C.createdAt]);
      const isDraft = state.publishEnabled && !getNotePublish(note);

      const actions = admin ? `
        <div class="note-card-actions">
          <button class="note-action-btn" data-action="edit-note" data-note-id="${escapeHTML(id)}" aria-label="Edit note" title="Edit">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
          </button>
          <button class="note-action-btn delete" data-action="delete-note" data-note-id="${escapeHTML(id)}" aria-label="Delete note" title="Delete">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      ` : '';

      return `
        <article class="note-card" data-note-id="${escapeHTML(id)}" tabindex="0" role="button" aria-label="${admin ? 'Open note' : 'Read note'} ${escapeHTML(title)}">
          <div class="note-card-top">
            <span class="note-subject-badge" title="${escapeHTML(subjectName)}">
              <span class="badge-dot" aria-hidden="true"></span>
              ${escapeHTML(subjectName)}
            </span>
            ${actions}
          </div>
          <h3 class="note-title">${escapeHTML(title)}${isDraft && admin ? '<span class="note-badge-draft">Draft</span>' : ''}</h3>
          <p class="note-preview">${escapeHTML(preview)}</p>
          <div class="note-footer">
            <span class="note-date">Updated ${escapeHTML(date)}</span>
            <span class="note-footer-hint">${admin ? 'Click to open' : 'Click to read'}</span>
          </div>
        </article>
      `;
    }).join('');
  }

  function updateAuthUI() {
    const admin = isAdmin();
    const hasSession = Boolean(auth.session);

    els.setupNotice.hidden = Boolean(supabase);
    els.loadingState.hidden = !supabase || !ui.loadingData;
    els.notesGrid.hidden = !supabase || ui.loadingData;

    els.authStatus.classList.toggle('is-admin', admin);
    els.authStatusText.textContent = admin
      ? 'Admin signed in'
      : hasSession
        ? 'Signed in (read-only)'
        : 'Public view';

    els.authBtnLabel.textContent = admin ? 'Sign out' : 'Admin login';
    els.authBtn.setAttribute('aria-label', admin ? 'Sign out' : 'Admin login');

    els.newNoteBtn.hidden = !admin;
    els.addSubjectBtn.hidden = !admin;
    els.heroAddSubjectBtn.hidden = !admin;
    els.addTeamBtn.hidden = !admin;
    els.addNewsBtn.hidden = !admin;

    const heroLabel = els.heroNewNoteBtn.querySelector('span');
    heroLabel.textContent = admin ? 'Write a note' : 'Admin login';
    els.heroNewNoteBtn.dataset.mode = admin ? 'new-note' : 'login';
  }

  function render() {
    renderSubjects();
    renderStats();
    renderHeader();
    renderNotes();
    renderTeam();
    renderNews();
    if (!els.noteModal.classList.contains('show')) syncSubjectSelect();
    updateAuthUI();
  }

  // ---------- Subject select (note modal) ----------
  function syncSubjectSelect(selectedId) {
    const current = selectedId !== undefined ? selectedId : els.noteSubjectSelect.value;
    const options = ['<option value="">No subject (General)</option>'];

    state.subjects
      .slice()
      .sort((a, b) => String(a[C.subjectName]).localeCompare(String(b[C.subjectName]), undefined, { sensitivity: 'base' }))
      .forEach((s) => {
        const id = String(s[C.subjectId]);
        options.push(`<option value="${escapeHTML(id)}">${escapeHTML(s[C.subjectName])}</option>`);
      });

    els.noteSubjectSelect.innerHTML = options.join('');

    if (current && state.subjects.some((s) => sameId(s[C.subjectId], current))) {
      els.noteSubjectSelect.value = current;
    } else if (state.activeSubjectId !== 'all' && state.subjects.some((s) => sameId(s[C.subjectId], state.activeSubjectId))) {
      if (!ui.editingNoteId) els.noteSubjectSelect.value = state.activeSubjectId;
    } else {
      els.noteSubjectSelect.value = '';
    }
  }

  // ---------- Sidebar (mobile) ----------
  function openSidebar() {
    els.sidebar.classList.add('open');
    els.sidebarOverlay.classList.add('show');
    els.menuBtn.setAttribute('aria-expanded', 'true');
  }

  function closeSidebar() {
    els.sidebar.classList.remove('open');
    els.sidebarOverlay.classList.remove('show');
    els.menuBtn.setAttribute('aria-expanded', 'false');
  }

  // ---------- Modal helpers ----------
  function openModal(modalEl) {
    modalEl.classList.add('show');
    modalEl.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(modalEl) {
    modalEl.classList.remove('show');
    modalEl.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal.show')) {
      document.body.style.overflow = '';
    }
  }

  function closeAllModals() {
    [els.noteModal, els.subjectModal, els.confirmModal, els.loginModal, els.teamModal, els.newsModal].forEach(closeModal);
    ui.editingNoteId = null;
    ui.editingSubjectId = null;
    ui.editingTeamId = null;
    ui.editingNewsId = null;
    ui.confirmAction = null;
  }

  // ---------- Toast ----------
  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  // ---------- Note modal ----------
  function openNoteModal(noteId = null, { readonly = false } = {}) {
    const isReadonly = readonly || !isAdmin();
    ui.editingNoteId = isReadonly ? null : noteId;
    els.noteFormError.textContent = '';

    if (noteId) {
      const note = state.notes.find((n) => sameId(n[C.noteId], noteId));
      if (!note) {
        showToast('Note not found.', 'error');
        return;
      }

      els.noteModalEyebrow.textContent = isReadonly ? 'Published note' : 'Edit note';
      els.noteModalTitle.textContent = isReadonly ? 'Read note' : 'Edit your note';
      els.noteTitleInput.value = String(note[C.noteTitle] || '');
      els.noteContentInput.value = String(note[C.noteContent] || '');
      syncSubjectSelect(note[C.noteSubjectId] ? String(note[C.noteSubjectId]) : '');
      els.noteModalMeta.textContent = isReadonly
        ? `Updated ${formatDateLong(note[C.updatedAt] || note[C.createdAt])} · Read-only view`
        : `Last updated: ${formatDateLong(note[C.updatedAt] || note[C.createdAt])}`;
      els.saveNoteBtn.querySelector('span').textContent = 'Update note';
      els.notePublishInput.checked = getNotePublish(note);
    } else {
      els.noteModalEyebrow.textContent = 'New note';
      els.noteModalTitle.textContent = 'Write your note';
      els.noteTitleInput.value = '';
      els.noteContentInput.value = '';
      syncSubjectSelect(state.activeSubjectId !== 'all' ? state.activeSubjectId : '');
      els.noteModalMeta.textContent = 'Tip: Use a clear title so you can find this note later.';
      els.saveNoteBtn.querySelector('span').textContent = 'Save note';
      els.notePublishInput.checked = true;
    }

    els.noteTitleInput.disabled = isReadonly;
    els.noteContentInput.disabled = isReadonly;
    els.noteSubjectSelect.disabled = isReadonly;
    els.saveNoteBtn.hidden = isReadonly;
    els.cancelNoteBtn.textContent = isReadonly ? 'Close' : 'Cancel';
    els.publishRow.hidden = isReadonly || !state.publishEnabled;

    updateCharCount();
    openModal(els.noteModal);
    requestAnimationFrame(() => {
      if (isReadonly) els.cancelNoteBtn.focus();
      else els.noteTitleInput.focus();
    });
  }

  function closeNoteModal() {
    closeModal(els.noteModal);
    ui.editingNoteId = null;
    els.noteFormError.textContent = '';
  }

  function updateCharCount() {
    const len = els.noteContentInput.value.length;
    els.charCount.textContent = len === 1 ? '1 character' : `${len} characters`;
  }

  async function saveNote() {
    if (!requireAdmin() || ui.saving) return;

    const title = els.noteTitleInput.value.trim();
    const content = els.noteContentInput.value.trim();
    const subjectId = els.noteSubjectSelect.value || null;

    if (!title) {
      els.noteFormError.textContent = 'Please enter a note title.';
      els.noteTitleInput.focus();
      return;
    }

    if (!content) {
      els.noteFormError.textContent = 'Please write some note content before saving.';
      els.noteContentInput.focus();
      return;
    }

    if (!ui.editingNoteId && !state.subjects.some((s) => sameId(s[C.subjectId], subjectId)) && subjectId !== null) {
      els.noteFormError.textContent = 'Please choose a valid subject.';
      return;
    }

    const payload = {
      [C.noteTitle]: title,
      [C.noteContent]: content,
      [C.noteSubjectId]: toDbId(subjectId)
    };
    if (state.publishEnabled) payload[C.publish] = els.notePublishInput.checked;
    if (ui.editingNoteId && state.hasUpdatedAt) payload[C.updatedAt] = new Date().toISOString();

    ui.saving = true;
    els.saveNoteBtn.disabled = true;

    try {
      const query = ui.editingNoteId
        ? supabase.from(C.notesTable).update(payload).eq(C.noteId, toDbId(ui.editingNoteId))
        : supabase.from(C.notesTable).insert(payload);

      const { error } = await query;
      if (error) throw error;

      await refreshAll();
      showToast(ui.editingNoteId ? 'Note updated.' : 'Note saved.', 'success');
      closeNoteModal();
    } catch (err) {
      showSupabaseError(err, 'Could not save note');
    } finally {
      ui.saving = false;
      els.saveNoteBtn.disabled = false;
    }
  }

  // ---------- Subject modal ----------
  function openSubjectModal(subjectId = null) {
    if (!requireAdmin()) return;

    ui.editingSubjectId = subjectId;
    els.subjectFormError.textContent = '';

    if (subjectId) {
      const subject = state.subjects.find((s) => sameId(s[C.subjectId], subjectId));
      if (!subject) {
        showToast('Subject not found.', 'error');
        return;
      }
      els.subjectModalEyebrow.textContent = 'Rename subject';
      els.subjectModalTitle.textContent = 'Rename subject folder';
      els.subjectNameInput.value = String(subject[C.subjectName] || '');
      els.saveSubjectBtn.textContent = 'Update subject';
    } else {
      els.subjectModalEyebrow.textContent = 'Subject folder';
      els.subjectModalTitle.textContent = 'Create a subject';
      els.subjectNameInput.value = '';
      els.saveSubjectBtn.textContent = 'Save subject';
    }

    openModal(els.subjectModal);
    requestAnimationFrame(() => els.subjectNameInput.focus());
  }

  function closeSubjectModal() {
    closeModal(els.subjectModal);
    ui.editingSubjectId = null;
    els.subjectFormError.textContent = '';
  }

  async function saveSubject() {
    if (!requireAdmin() || ui.saving) return;

    const name = els.subjectNameInput.value.trim();

    if (!name) {
      els.subjectFormError.textContent = 'Please enter a subject name.';
      els.subjectNameInput.focus();
      return;
    }

    const normalized = name.toLowerCase();
    const duplicate = state.subjects.some((s) => {
      if (ui.editingSubjectId && sameId(s[C.subjectId], ui.editingSubjectId)) return false;
      return String(s[C.subjectName]).trim().toLowerCase() === normalized;
    });

    if (duplicate) {
      els.subjectFormError.textContent = 'A subject with this name already exists.';
      els.subjectNameInput.focus();
      return;
    }

    ui.saving = true;
    els.saveSubjectBtn.disabled = true;

    try {
      const query = ui.editingSubjectId
        ? supabase.from(C.subjectsTable).update({ [C.subjectName]: name }).eq(C.subjectId, toDbId(ui.editingSubjectId))
        : supabase.from(C.subjectsTable).insert({ [C.subjectName]: name });

      const { error } = await query;
      if (error) throw error;

      await refreshAll();
      showToast(ui.editingSubjectId ? 'Subject renamed.' : 'Subject created.', 'success');
      closeSubjectModal();
    } catch (err) {
      showSupabaseError(err, 'Could not save subject');
    } finally {
      ui.saving = false;
      els.saveSubjectBtn.disabled = false;
    }
  }

  // ---------- Confirm modal ----------
  function openConfirm({ title, message, confirmLabel = 'Delete', onConfirm }) {
    ui.confirmAction = onConfirm;
    els.confirmModalTitle.textContent = title;
    els.confirmModalMessage.textContent = message;
    els.confirmActionBtn.textContent = confirmLabel;
    openModal(els.confirmModal);
    requestAnimationFrame(() => els.confirmActionBtn.focus());
  }

  function closeConfirmModal() {
    closeModal(els.confirmModal);
    ui.confirmAction = null;
  }

  async function runConfirmAction() {
    const action = ui.confirmAction;
    closeConfirmModal();
    if (typeof action === 'function') {
      els.confirmActionBtn.disabled = true;
      try {
        await action();
      } finally {
        els.confirmActionBtn.disabled = false;
      }
    }
  }

  // ---------- Actions ----------
  function selectSubject(subjectId) {
    state.activeSubjectId = subjectId;
    render();
    closeSidebar();
  }

  function requestDeleteSubject(subjectId) {
    if (!requireAdmin()) return;

    const subject = state.subjects.find((s) => sameId(s[C.subjectId], subjectId));
    if (!subject) return;

    const noteCount = state.notes.filter((n) => sameId(n[C.noteSubjectId], subjectId)).length;
    const noteText = noteCount === 1 ? '1 note' : `${noteCount} notes`;
    const message = noteCount > 0
      ? `Delete "${subject[C.subjectName]}"? ${noteText} in this subject will be kept, but moved to General (no subject).`
      : `Delete "${subject[C.subjectName]}"? This subject folder will be removed.`;

    openConfirm({
      title: 'Delete subject',
      message,
      confirmLabel: 'Delete subject',
      onConfirm: async () => {
        if (!requireAdmin() || ui.saving) return;
        ui.saving = true;
        try {
          const dbId = toDbId(subjectId);

          // Preserve existing behavior even if your FK is ON DELETE RESTRICT.
          if (noteCount > 0) {
            const { error: moveError } = await supabase
              .from(C.notesTable)
              .update({ [C.noteSubjectId]: null })
              .eq(C.noteSubjectId, dbId);
            if (moveError) throw moveError;
          }

          const { error } = await supabase
            .from(C.subjectsTable)
            .delete()
            .eq(C.subjectId, dbId);
          if (error) throw error;

          if (state.activeSubjectId === subjectId) state.activeSubjectId = 'all';
          await refreshAll();
          showToast('Subject deleted.', 'success');
        } catch (err) {
          showSupabaseError(err, 'Could not delete subject');
        } finally {
          ui.saving = false;
        }
      }
    });
  }

  function requestDeleteNote(noteId) {
    if (!requireAdmin()) return;

    const note = state.notes.find((n) => sameId(n[C.noteId], noteId));
    if (!note) return;

    openConfirm({
      title: 'Delete note',
      message: `Delete "${note[C.noteTitle] || 'Untitled note'}"? This action cannot be undone.`,
      confirmLabel: 'Delete note',
      onConfirm: async () => {
        if (!requireAdmin() || ui.saving) return;
        ui.saving = true;
        try {
          const { error } = await supabase
            .from(C.notesTable)
            .delete()
            .eq(C.noteId, toDbId(noteId));
          if (error) throw error;

          await refreshAll();
          showToast('Note deleted.', 'success');
        } catch (err) {
          showSupabaseError(err, 'Could not delete note');
        } finally {
          ui.saving = false;
        }
      }
    });
  }

  function handleNoteGridClick(e) {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const action = actionBtn.dataset.action;
      const noteId = actionBtn.dataset.noteId;
      if (action === 'edit-note' && noteId) {
        e.preventDefault();
        e.stopPropagation();
        if (requireAdmin()) openNoteModal(noteId);
        return;
      }
      if (action === 'delete-note' && noteId) {
        e.preventDefault();
        e.stopPropagation();
        requestDeleteNote(noteId);
        return;
      }
    }

    const card = e.target.closest('.note-card[data-note-id]');
    if (card) {
      openNoteModal(card.dataset.noteId, { readonly: !isAdmin() });
    }
  }

  function handleNoteGridKeydown(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.closest('[data-action]')) return;
    const card = e.target.closest('.note-card[data-note-id]');
    if (card) {
      e.preventDefault();
      openNoteModal(card.dataset.noteId, { readonly: !isAdmin() });
    }
  }

  function handleSubjectListClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, subjectId } = btn.dataset;
    if (!subjectId) return;

    if (action === 'select-subject') {
      selectSubject(subjectId);
    } else if (action === 'edit-subject') {
      openSubjectModal(subjectId);
    } else if (action === 'delete-subject') {
      requestDeleteSubject(subjectId);
    }
  }

  function handleEmptyStateClick(e) {
    const btn = e.target.closest('button');
    if (!btn) return;

    if (btn.dataset.action === 'clear-search') {
      state.searchQuery = '';
      els.searchInput.value = '';
      render();
      els.searchInput.focus();
      return;
    }

    if (requireAdmin()) openNoteModal();
  }

  // ---------- Team (Meet Our Team) ----------
  function getVisibleTeam() {
    const admin = isAdmin();
    let items = [...state.team];
    if (!admin) items = items.filter((m) => getTeamPublish(m));
    items.sort((a, b) => {
      const ao = Number(a[T.order] ?? 0);
      const bo = Number(b[T.order] ?? 0);
      if (ao !== bo) return ao - bo;
      return String(a[T.name] || '').localeCompare(String(b[T.name] || ''));
    });
    return items;
  }

  function renderTeam() {
    const admin = isAdmin();
    els.teamLoadingState.hidden = !supabase || !ui.loadingTeam;
    els.teamGrid.hidden = !supabase || ui.loadingTeam;
    if (!supabase || ui.loadingTeam) { els.teamEmptyState.classList.remove('show'); return; }

    const items = getVisibleTeam();
    els.teamCountPill.textContent = items.length === 1 ? '1 member' : `${items.length} members`;

    if (items.length === 0) {
      els.teamGrid.innerHTML = '';
      els.teamEmptyState.classList.add('show');
      const t = els.teamEmptyState.querySelector('.empty-title');
      const p = els.teamEmptyState.querySelector('.empty-text');
      if (admin) { t.textContent = 'No team members yet'; p.textContent = 'Add a team member profile to show it here.'; }
      else { t.textContent = 'No team members yet'; p.textContent = 'Published team profiles will appear here soon.'; }
      return;
    }

    els.teamEmptyState.classList.remove('show');
    els.teamGrid.innerHTML = items.map((m) => {
      const id = String(m[T.id]);
      const name = String(m[T.name] || 'Unnamed member');
      const role = String(m[T.designation] || '');
      const bio = String(m[T.bio] || '');
      const qual = String(m[T.qualifications] || '');
      const skills = String(m[T.skills] || '');
      const photo = teamPhotoUrl(m[T.photoPath]);
      const links = normalizeSocialLinks(m[T.socialLinks]);
      const isDraft = !getTeamPublish(m);
      const initial = (name.trim().charAt(0) || 'U').toUpperCase();
      const avatar = photo
        ? `<img class="team-photo" src="${escapeHTML(photo)}" alt="${escapeHTML(name)} photo" loading="lazy">`
        : `<div class="team-avatar" aria-hidden="true">${escapeHTML(initial)}</div>`;
      const socials = links.length ? `
        <div class="team-socials">
          ${links.map((l) => `<a class="social-link" href="${escapeHTML(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(l.label || 'Link')}</a>`).join('')}
        </div>` : '';
      const adminActions = admin ? `
        <div class="team-admin-actions">
          <button class="btn-ghost btn-sm" data-action="edit-team" data-team-id="${escapeHTML(id)}">Edit</button>
          <button class="btn-ghost btn-sm danger" data-action="delete-team" data-team-id="${escapeHTML(id)}">Delete</button>
        </div>` : '';

      return `
        <article class="team-card">
          <div class="team-photo-wrap">${avatar}</div>
          <div class="team-card-body">
            <div class="team-card-top">
              <div>
                <h3 class="team-name">${escapeHTML(name)}</h3>
                ${role ? `<p class="team-role">${escapeHTML(role)}</p>` : ''}
              </div>
              ${isDraft && admin ? '<span class="note-badge-draft">Draft</span>' : ''}
            </div>
            ${bio ? `<p class="team-bio">${escapeHTML(bio)}</p>` : ''}
            ${qual ? `<div class="team-meta-block"><span class="team-meta-label">Qualifications</span>${escapeHTML(qual)}</div>` : ''}
            ${skills ? `<div class="team-meta-block"><span class="team-meta-label">Skills</span>${escapeHTML(skills)}</div>` : ''}
            ${socials}
            ${adminActions}
          </div>
        </article>`;
    }).join('');
  }

  function openTeamModal(memberId = null) {
    if (!requireAdmin()) return;
    ui.editingTeamId = memberId;
    els.teamFormError.textContent = '';
    els.teamPhotoInput.value = '';

    if (memberId) {
      const m = state.team.find((x) => sameId(x[T.id], memberId));
      if (!m) { showToast('Team member not found.', 'error'); return; }
      els.teamModalEyebrow.textContent = 'Edit profile';
      els.teamModalTitle.textContent = 'Edit team member';
      els.teamNameInput.value = String(m[T.name] || '');
      els.teamDesignationInput.value = String(m[T.designation] || '');
      els.teamBioInput.value = String(m[T.bio] || '');
      els.teamQualificationsInput.value = String(m[T.qualifications] || '');
      els.teamSkillsInput.value = String(m[T.skills] || '');
      els.teamOrderInput.value = String(m[T.order] ?? 0);
      els.teamPublishInput.checked = getTeamPublish(m);
      setSocialInputs(normalizeSocialLinks(m[T.socialLinks]));
      els.teamPhotoHint.textContent = m[T.photoPath] ? 'Leave empty to keep the current photo. JPG, PNG, WEBP or GIF (max 5 MB).' : 'Optional. JPG, PNG, WEBP or GIF (max 5 MB).';
      els.teamModalMeta.textContent = `Last updated: ${formatDateLong(m[T.updatedAt] || m[T.createdAt])}`;
      els.saveTeamBtn.querySelector('span').textContent = 'Update member';
    } else {
      els.teamModalEyebrow.textContent = 'Team profile';
      els.teamModalTitle.textContent = 'Add team member';
      els.teamNameInput.value = '';
      els.teamDesignationInput.value = '';
      els.teamBioInput.value = '';
      els.teamQualificationsInput.value = '';
      els.teamSkillsInput.value = '';
      els.teamOrderInput.value = '0';
      els.teamPublishInput.checked = true;
      setSocialInputs([]);
      els.teamPhotoHint.textContent = 'Optional. JPG, PNG, WEBP or GIF (max 5 MB).';
      els.teamModalMeta.textContent = 'Tip: A clear photo and short bio build trust.';
      els.saveTeamBtn.querySelector('span').textContent = 'Save member';
    }

    openModal(els.teamModal);
    requestAnimationFrame(() => els.teamNameInput.focus());
  }

  function closeTeamModal() {
    closeModal(els.teamModal);
    ui.editingTeamId = null;
    els.teamFormError.textContent = '';
    els.teamPhotoInput.value = '';
  }

  async function saveTeamMember() {
    if (!requireAdmin() || ui.saving) return;
    const name = els.teamNameInput.value.trim();
    const designation = els.teamDesignationInput.value.trim();
    const bio = els.teamBioInput.value.trim();
    const qualifications = els.teamQualificationsInput.value.trim();
    const skills = els.teamSkillsInput.value.trim();
    const orderVal = Number(els.teamOrderInput.value || 0);
    const file = els.teamPhotoInput.files && els.teamPhotoInput.files[0];
    const socialResult = collectSocialLinks();

    if (!name) { els.teamFormError.textContent = 'Please enter the full name.'; els.teamNameInput.focus(); return; }
    if (!designation) { els.teamFormError.textContent = 'Please enter a designation.'; els.teamDesignationInput.focus(); return; }
    if (socialResult.error) { els.teamFormError.textContent = socialResult.error; return; }
    if (file) {
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
      if (!allowed.includes(file.type)) { els.teamFormError.textContent = 'Photo must be a JPG, PNG, WEBP, or GIF image.'; return; }
      if (file.size > 5 * 1024 * 1024) { els.teamFormError.textContent = 'Photo is too large (max 5 MB).'; return; }
    }

    const existing = ui.editingTeamId ? state.team.find((x) => sameId(x[T.id], ui.editingTeamId)) : null;
    if (ui.editingTeamId && !existing) { showToast('Team member not found.', 'error'); closeTeamModal(); return; }

    ui.saving = true;
    els.saveTeamBtn.disabled = true;
    let uploadedPath = null;
    try {
      let photoPath = existing ? (existing[T.photoPath] || null) : null;
      if (file) {
        uploadedPath = makeStoragePath('profiles', file.name, 'jpg');
        const { error: upErr } = await supabase.storage.from(T.bucket).upload(uploadedPath, file, {
          upsert: false, contentType: file.type, cacheControl: '3600'
        });
        if (upErr) throw upErr;
        photoPath = uploadedPath;
      }

      const payload = {
        [T.name]: name,
        [T.designation]: designation,
        [T.bio]: bio,
        [T.qualifications]: qualifications,
        [T.skills]: skills,
        [T.socialLinks]: socialResult.links,
        [T.photoPath]: photoPath,
        [T.publish]: els.teamPublishInput.checked,
        [T.order]: Number.isFinite(orderVal) ? orderVal : 0
      };
      if (ui.editingTeamId && existing && Object.prototype.hasOwnProperty.call(existing, T.updatedAt)) {
        payload[T.updatedAt] = new Date().toISOString();
      }

      const query = ui.editingTeamId
        ? supabase.from(T.table).update(payload).eq(T.id, toDbId(ui.editingTeamId))
        : supabase.from(T.table).insert(payload);
      const { error } = await query;
      if (error) throw error;

      if (file && existing && existing[T.photoPath] && existing[T.photoPath] !== photoPath) {
        await supabase.storage.from(T.bucket).remove([existing[T.photoPath]]);
      }

      await refreshTeam();
      showToast(ui.editingTeamId ? 'Team member updated.' : 'Team member added.', 'success');
      closeTeamModal();
    } catch (err) {
      if (uploadedPath) { try { await supabase.storage.from(T.bucket).remove([uploadedPath]); } catch (_) { /* ignore */ } }
      showSupabaseError(err, 'Could not save team member');
    } finally {
      ui.saving = false;
      els.saveTeamBtn.disabled = false;
    }
  }

  function requestDeleteTeamMember(memberId) {
    if (!requireAdmin()) return;
    const m = state.team.find((x) => sameId(x[T.id], memberId));
    if (!m) return;
    openConfirm({
      title: 'Delete team member',
      message: `Delete "${m[T.name] || 'this team member'}"? This will remove their profile and photo.`,
      confirmLabel: 'Delete member',
      onConfirm: async () => {
        if (!requireAdmin() || ui.saving) return;
        ui.saving = true;
        try {
          const { error } = await supabase.from(T.table).delete().eq(T.id, toDbId(memberId));
          if (error) throw error;
          if (m[T.photoPath]) { await supabase.storage.from(T.bucket).remove([m[T.photoPath]]); }
          await refreshTeam();
          showToast('Team member deleted.', 'success');
        } catch (err) {
          showSupabaseError(err, 'Could not delete team member');
        } finally {
          ui.saving = false;
        }
      }
    });
  }

  function handleTeamGridClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, teamId } = btn.dataset;
    if (action === 'edit-team' && teamId) openTeamModal(teamId);
    if (action === 'delete-team' && teamId) requestDeleteTeamMember(teamId);
  }

  // ---------- Today's News ----------
  function getVisibleNews() {
    const admin = isAdmin();
    let items = [...state.news];
    if (!admin) items = items.filter((n) => getNewsPublish(n));
    items.sort((a, b) => String(b[N.date] || '').localeCompare(String(a[N.date] || '')));
    return items;
  }

  function renderNews() {
    const admin = isAdmin();
    els.newsLoadingState.hidden = !supabase || !ui.loadingNews;
    els.newsList.hidden = !supabase || ui.loadingNews;
    if (!supabase || ui.loadingNews) { els.newsEmptyState.classList.remove('show'); return; }

    const items = getVisibleNews();
    els.newsCountPill.textContent = items.length === 1 ? '1 item' : `${items.length} items`;

    if (items.length === 0) {
      els.newsList.innerHTML = '';
      els.newsEmptyState.classList.add('show');
      const t = els.newsEmptyState.querySelector('.empty-title');
      const p = els.newsEmptyState.querySelector('.empty-text');
      if (admin) { t.textContent = 'No news items yet'; p.textContent = 'Add a PDF update for today (or any date).'; }
      else { t.textContent = 'No news published yet'; p.textContent = 'Published PDF updates will appear here for everyone to read and download.'; }
      return;
    }

    els.newsEmptyState.classList.remove('show');
    const today = todayISODate();
    els.newsList.innerHTML = items.map((n) => {
      const id = String(n[N.id]);
      const title = String(n[N.title] || 'Untitled update');
      const date = String(n[N.date] || '');
      const isPublished = getNewsPublish(n);
      const isToday = date === today;
      const busy = ui.newsActionId === id;
      const badge = !isPublished && admin
        ? '<span class="note-badge-draft">Draft</span>'
        : (isToday ? '<span class="note-badge-draft" style="background:#eaf7f1;color:#1f7a55;">Today</span>' : '');
      const adminActions = admin ? `
        <button class="btn-ghost btn-sm" data-action="toggle-news-publish" data-news-id="${escapeHTML(id)}">${isPublished ? 'Unpublish' : 'Publish'}</button>
        <button class="btn-ghost btn-sm" data-action="edit-news" data-news-id="${escapeHTML(id)}">Edit/Replace</button>
        <button class="btn-ghost btn-sm danger" data-action="delete-news" data-news-id="${escapeHTML(id)}">Delete</button>
      ` : '';

      return `
        <article class="news-card">
          <div class="news-main">
            <div class="news-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
            </div>
            <div class="news-body">
              <div class="news-topline">
                <span class="news-date-pill">${escapeHTML(formatNewsDate(date))}</span>
                ${badge}
              </div>
              <h3 class="news-title">${escapeHTML(title)}</h3>
              <p class="news-meta">${escapeHTML(n[N.fileName] || 'PDF document')} ${isPublished ? '· Available to public' : (admin ? '· Hidden from public' : '')}</p>
            </div>
          </div>
          <div class="news-actions">
            <button class="btn-secondary btn-sm" data-action="view-news" data-news-id="${escapeHTML(id)}" ${busy ? 'disabled' : ''}>${busy ? 'Opening...' : 'View / Download'}</button>
            ${adminActions}
          </div>
        </article>`;
    }).join('');
  }

  function openNewsModal(newsId = null) {
    if (!requireAdmin()) return;
    ui.editingNewsId = newsId;
    els.newsFormError.textContent = '';
    els.newsPdfInput.value = '';

    if (newsId) {
      const n = state.news.find((x) => sameId(x[N.id], newsId));
      if (!n) { showToast('News item not found.', 'error'); return; }
      els.newsModalEyebrow.textContent = "Today's News";
      els.newsModalTitle.textContent = 'Edit news PDF';
      els.newsTitleInput.value = String(n[N.title] || '');
      els.newsDateInput.value = String(n[N.date] || todayISODate());
      els.newsPublishInput.checked = getNewsPublish(n);
      els.newsPdfHint.textContent = 'Leave empty to keep the current PDF. Choose a new PDF to replace it (max 10 MB).';
      els.newsModalMeta.textContent = `Current file: ${n[N.fileName] || 'PDF'}`;
      els.saveNewsBtn.querySelector('span').textContent = 'Update news';
    } else {
      els.newsModalEyebrow.textContent = "Today's News";
      els.newsModalTitle.textContent = 'Add news PDF';
      els.newsTitleInput.value = '';
      els.newsDateInput.value = todayISODate();
      els.newsPublishInput.checked = true;
      els.newsPdfHint.textContent = 'PDF only (max 10 MB). One PDF per date.';
      els.newsModalMeta.textContent = 'Use a clear title and the correct date.';
      els.saveNewsBtn.querySelector('span').textContent = 'Save news';
    }

    openModal(els.newsModal);
    requestAnimationFrame(() => els.newsTitleInput.focus());
  }

  function closeNewsModal() {
    closeModal(els.newsModal);
    ui.editingNewsId = null;
    els.newsFormError.textContent = '';
    els.newsPdfInput.value = '';
  }

  async function saveNews() {
    if (!requireAdmin() || ui.saving) return;
    const title = els.newsTitleInput.value.trim();
    const newsDate = els.newsDateInput.value;
    const file = els.newsPdfInput.files && els.newsPdfInput.files[0];
    const isPublished = els.newsPublishInput.checked;
    const existing = ui.editingNewsId ? state.news.find((x) => sameId(x[N.id], ui.editingNewsId)) : null;

    if (!title) { els.newsFormError.textContent = 'Please enter a title.'; els.newsTitleInput.focus(); return; }
    if (!newsDate) { els.newsFormError.textContent = 'Please select a date.'; els.newsDateInput.focus(); return; }
    if (!existing && !file) { els.newsFormError.textContent = 'Please choose a PDF file to upload.'; return; }
    if (file) {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) { els.newsFormError.textContent = 'Only PDF files are allowed.'; return; }
      if (file.size > 10 * 1024 * 1024) { els.newsFormError.textContent = 'PDF is too large (max 10 MB).'; return; }
    }

    const conflict = state.news.find((x) => String(x[N.date]) === String(newsDate) && (!existing || !sameId(x[N.id], existing[N.id])));

    ui.saving = true;
    els.saveNewsBtn.disabled = true;
    let uploadedPath = null;
    try {
      if (file) {
        uploadedPath = makeStoragePath(newsDate, file.name, 'pdf');
        const { error: upErr } = await supabase.storage.from(N.bucket).upload(uploadedPath, file, {
          upsert: false, contentType: 'application/pdf', cacheControl: '3600'
        });
        if (upErr) throw upErr;
      }

      if (conflict) {
        // Replace the existing record for that date (one PDF per date rule)
        const oldPath = conflict[N.pdfPath];
        const payload = {
          [N.title]: title,
          [N.date]: newsDate,
          [N.publish]: isPublished,
          [N.pdfPath]: uploadedPath || oldPath,
          [N.fileName]: file ? file.name : (conflict[N.fileName] || null)
        };
        if (Object.prototype.hasOwnProperty.call(conflict, N.updatedAt)) payload[N.updatedAt] = new Date().toISOString();
        const { error } = await supabase.from(N.table).update(payload).eq(N.id, toDbId(conflict[N.id]));
        if (error) throw error;

        // If editing a different record, remove it (its date moved into conflict slot)
        if (existing && !sameId(existing[N.id], conflict[N.id])) {
          await supabase.from(N.table).delete().eq(N.id, toDbId(existing[N.id]));
          if (existing[N.pdfPath] && existing[N.pdfPath] !== oldPath && existing[N.pdfPath] !== uploadedPath) {
            await supabase.storage.from(N.bucket).remove([existing[N.pdfPath]]);
          }
        }
        if (uploadedPath && oldPath && oldPath !== uploadedPath) {
          await supabase.storage.from(N.bucket).remove([oldPath]);
        }
        await refreshNews();
        showToast('News PDF saved (replaced existing PDF for this date).', 'success');
        closeNewsModal();
        return;
      }

      const payload = {
        [N.title]: title,
        [N.date]: newsDate,
        [N.publish]: isPublished
      };
      if (uploadedPath) { payload[N.pdfPath] = uploadedPath; payload[N.fileName] = file.name; }
      else if (existing) { payload[N.pdfPath] = existing[N.pdfPath]; payload[N.fileName] = existing[N.fileName] || null; }
      if (existing && Object.prototype.hasOwnProperty.call(existing, N.updatedAt)) payload[N.updatedAt] = new Date().toISOString();

      const query = existing
        ? supabase.from(N.table).update(payload).eq(N.id, toDbId(existing[N.id]))
        : supabase.from(N.table).insert(payload);
      const { error } = await query;
      if (error) throw error;

      if (uploadedPath && existing && existing[N.pdfPath] && existing[N.pdfPath] !== uploadedPath) {
        await supabase.storage.from(N.bucket).remove([existing[N.pdfPath]]);
      }

      await refreshNews();
      showToast(existing ? 'News updated.' : 'News PDF saved.', 'success');
      closeNewsModal();
    } catch (err) {
      if (uploadedPath) { try { await supabase.storage.from(N.bucket).remove([uploadedPath]); } catch (_) { /* ignore */ } }
      showSupabaseError(err, 'Could not save news PDF');
    } finally {
      ui.saving = false;
      els.saveNewsBtn.disabled = false;
    }
  }

  async function viewNewsPdf(newsId) {
    const n = state.news.find((x) => sameId(x[N.id], newsId));
    if (!n) { showToast('News item not found.', 'error'); return; }
    if (!n[N.pdfPath]) { showToast('No PDF file is attached to this item.', 'error'); return; }
    ui.newsActionId = String(newsId);
    renderNews();
    try {
      // REQUIRED: createSignedUrl() for private news-pdfs bucket. Never getPublicUrl().
      const url = await createNewsSignedUrl(n[N.pdfPath]);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showSupabaseError(err, 'Could not open PDF');
    } finally {
      ui.newsActionId = null;
      renderNews();
    }
  }

  async function toggleNewsPublish(newsId) {
    if (!requireAdmin() || ui.saving) return;
    const n = state.news.find((x) => sameId(x[N.id], newsId));
    if (!n) return;
    ui.saving = true;
    try {
      const next = !getNewsPublish(n);
      const payload = { [N.publish]: next };
      if (Object.prototype.hasOwnProperty.call(n, N.updatedAt)) payload[N.updatedAt] = new Date().toISOString();
      const { error } = await supabase.from(N.table).update(payload).eq(N.id, toDbId(newsId));
      if (error) throw error;
      await refreshNews();
      showToast(next ? 'News published.' : 'News unpublished.', 'success');
    } catch (err) {
      showSupabaseError(err, 'Could not update publish status');
    } finally {
      ui.saving = false;
    }
  }

  function requestDeleteNews(newsId) {
    if (!requireAdmin()) return;
    const n = state.news.find((x) => sameId(x[N.id], newsId));
    if (!n) return;
    openConfirm({
      title: 'Delete news PDF',
      message: `Delete "${n[N.title] || 'this news item'}" (${n[N.date] || 'no date'})? The PDF file will also be removed.`,
      confirmLabel: 'Delete news',
      onConfirm: async () => {
        if (!requireAdmin() || ui.saving) return;
        ui.saving = true;
        try {
          const { error } = await supabase.from(N.table).delete().eq(N.id, toDbId(newsId));
          if (error) throw error;
          if (n[N.pdfPath]) { await supabase.storage.from(N.bucket).remove([n[N.pdfPath]]); }
          await refreshNews();
          showToast('News deleted.', 'success');
        } catch (err) {
          showSupabaseError(err, 'Could not delete news');
        } finally {
          ui.saving = false;
        }
      }
    });
  }

  function handleNewsListClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, newsId } = btn.dataset;
    if (!newsId) return;
    if (action === 'view-news') viewNewsPdf(newsId);
    if (action === 'edit-news') openNewsModal(newsId);
    if (action === 'delete-news') requestDeleteNews(newsId);
    if (action === 'toggle-news-publish') toggleNewsPublish(newsId);
  }

  // ---------- Search ----------
  const handleSearch = debounce((value) => {
    state.searchQuery = value;
    render();
  }, 180);

  // ---------- Login / logout ----------
  function openLoginModal() {
    els.loginFormError.textContent = '';
    els.loginForm.reset();
    openModal(els.loginModal);
    requestAnimationFrame(() => els.loginEmail.focus());
  }

  function closeLoginModal() {
    closeModal(els.loginModal);
    els.loginFormError.textContent = '';
  }

  async function submitLogin(e) {
    e.preventDefault();
    if (!supabase) {
      showToast('Finish setting up supabase-config.js first.', 'error');
      return;
    }

    els.loginFormError.textContent = '';
    const email = els.loginEmail.value.trim();
    const password = els.loginPassword.value;

    if (!email || !password) {
      els.loginFormError.textContent = 'Please enter both email and password.';
      return;
    }

    els.loginSubmitBtn.disabled = true;
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      closeLoginModal();
      showToast('Signed in as admin.', 'success');
      // onAuthStateChange reloads data under admin RLS scope.
    } catch (err) {
      const msg = err?.message || '';
      if (/invalid login credentials/i.test(msg)) {
        els.loginFormError.textContent = 'Incorrect email or password.';
      } else if (/email not confirmed/i.test(msg)) {
        els.loginFormError.textContent = 'Please confirm your email in Supabase first.';
      } else {
        els.loginFormError.textContent = msg || 'Sign in failed. Please try again.';
      }
    } finally {
      els.loginSubmitBtn.disabled = false;
    }
  }

  async function logout() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      showSupabaseError(error, 'Could not sign out');
      return;
    }
    showToast('Signed out.', 'info');
    // onAuthStateChange reloads data under public RLS scope.
  }

  // ---------- Global keyboard handling ----------
  function handleGlobalKeydown(e) {
    if (e.key !== 'Escape') return;

    if (els.confirmModal.classList.contains('show')) {
      closeConfirmModal();
    } else if (els.subjectModal.classList.contains('show')) {
      closeSubjectModal();
    } else if (els.noteModal.classList.contains('show')) {
      closeNoteModal();
    } else if (els.teamModal.classList.contains('show')) {
      closeTeamModal();
    } else if (els.newsModal.classList.contains('show')) {
      closeNewsModal();
    } else if (els.loginModal.classList.contains('show')) {
      closeLoginModal();
    } else if (els.sidebar.classList.contains('open')) {
      closeSidebar();
      els.menuBtn.focus();
    }
  }

  // ---------- Events ----------
  function bindEvents() {
    // Sidebar
    els.menuBtn.addEventListener('click', openSidebar);
    els.sidebarClose.addEventListener('click', closeSidebar);
    els.sidebarOverlay.addEventListener('click', closeSidebar);

    // All notes filter
    els.allNotesBtn.addEventListener('click', () => selectSubject('all'));

    // Subject list (delegation)
    els.subjectList.addEventListener('click', handleSubjectListClick);

    // Auth / hero actions
    els.authBtn.addEventListener('click', () => {
      if (isAdmin()) logout();
      else openLoginModal();
    });

    els.heroNewNoteBtn.addEventListener('click', () => {
      if (isAdmin()) openNoteModal();
      else openLoginModal();
    });

    els.heroAddSubjectBtn.addEventListener('click', () => openSubjectModal());

    // New note / add subject buttons
    els.newNoteBtn.addEventListener('click', () => openNoteModal());
    els.emptyNewNoteBtn.addEventListener('click', handleEmptyStateClick);
    els.addSubjectBtn.addEventListener('click', () => openSubjectModal());

    // Notes grid (delegation)
    els.notesGrid.addEventListener('click', handleNoteGridClick);
    els.notesGrid.addEventListener('keydown', handleNoteGridKeydown);

    // Team
    els.addTeamBtn.addEventListener('click', () => openTeamModal());
    els.teamGrid.addEventListener('click', handleTeamGridClick);
    els.closeTeamModalBtn.addEventListener('click', closeTeamModal);
    els.cancelTeamBtn.addEventListener('click', closeTeamModal);
    els.teamModalBackdrop.addEventListener('click', closeTeamModal);
    els.saveTeamBtn.addEventListener('click', saveTeamMember);

    // News
    els.addNewsBtn.addEventListener('click', () => openNewsModal());
    els.newsList.addEventListener('click', handleNewsListClick);
    els.closeNewsModalBtn.addEventListener('click', closeNewsModal);
    els.cancelNewsBtn.addEventListener('click', closeNewsModal);
    els.newsModalBackdrop.addEventListener('click', closeNewsModal);
    els.saveNewsBtn.addEventListener('click', saveNews);

    // Search
    els.searchInput.addEventListener('input', (e) => handleSearch(e.target.value));

    // Note modal
    els.closeNoteModalBtn.addEventListener('click', closeNoteModal);
    els.cancelNoteBtn.addEventListener('click', closeNoteModal);
    els.noteModalBackdrop.addEventListener('click', closeNoteModal);
    els.saveNoteBtn.addEventListener('click', saveNote);
    els.noteContentInput.addEventListener('input', updateCharCount);

    els.noteModal.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && isAdmin()) {
        e.preventDefault();
        saveNote();
      }
    });

    // Subject modal
    els.closeSubjectModalBtn.addEventListener('click', closeSubjectModal);
    els.cancelSubjectBtn.addEventListener('click', closeSubjectModal);
    els.subjectModalBackdrop.addEventListener('click', closeSubjectModal);
    els.saveSubjectBtn.addEventListener('click', saveSubject);
    els.subjectNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveSubject();
      }
    });

    // Confirm modal
    els.closeConfirmModalBtn.addEventListener('click', closeConfirmModal);
    els.cancelConfirmBtn.addEventListener('click', closeConfirmModal);
    els.confirmModalBackdrop.addEventListener('click', closeConfirmModal);
    els.confirmActionBtn.addEventListener('click', runConfirmAction);

    // Login modal
    els.closeLoginModalBtn.addEventListener('click', closeLoginModal);
    els.cancelLoginBtn.addEventListener('click', closeLoginModal);
    els.loginModalBackdrop.addEventListener('click', closeLoginModal);
    els.loginForm.addEventListener('submit', submitLogin);

    // Global
    document.addEventListener('keydown', handleGlobalKeydown);

    window.addEventListener('resize', () => {
      if (window.innerWidth > 860) closeSidebar();
    });
  }

  // ---------- Init ----------
  async function init() {
    bindEvents();

    if (!isSupabaseConfigured()) {
      ui.loadingData = false;
      render();
      return;
    }

    ui.loadingData = true;
    render();

    try {
      supabase = await createSupabaseClient();
    } catch (err) {
      ui.loadingData = false;
      render();
      showSupabaseError(err, 'Could not load the Supabase client');
      console.error('Supabase client import failed:', err);
      return;
    }

    supabase.auth.onAuthStateChange((event, session) => {
      const wasAdmin = isAdmin();
      auth.session = session ?? null;

      if (event === 'INITIAL_SESSION') return;

      render();
      if (wasAdmin !== isAdmin() || event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        refreshAllContent({ showLoading: true });
      }
    });

    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) console.warn('Auth session check failed:', error);
      auth.session = data?.session ?? null;
    } catch (err) {
      console.warn('Auth session check failed:', err);
    }

    await refreshAllContent({ showLoading: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
