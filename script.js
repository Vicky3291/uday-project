/**
 * Uday Project - Study Notes App
 * --------------------------------
 * Handles subjects, notes, editing, deletion, search, filtering,
 * and local persistence (browser localStorage).
 */

(() => {
  'use strict';

  // ---------- Storage ----------
  const STORAGE_KEY = 'uday_project_v1';

  // ---------- Utilities ----------
  const uid = () => 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);

  const escapeHTML = (str) => {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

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
    const found = subjects.find((s) => s.id === subjectId);
    return found ? found.name : 'General';
  };

  const debounce = (fn, delay = 250) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  };

  // ---------- Default data ----------
  const createDefaultData = () => {
    const now = new Date().toISOString();
    const earlier = new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString();
    const yesterday = new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString();

    const subjects = [
      { id: uid(), name: 'Mathematics', createdAt: now },
      { id: uid(), name: 'Science', createdAt: now },
      { id: uid(), name: 'English', createdAt: now }
    ];

    const notes = [
      {
        id: uid(),
        title: 'Welcome to Uday Project',
        subjectId: subjects[2].id,
        content:
          'This is your personal study space.\n\nYou can:\n- Create subject folders\n- Write and save study notes\n- Edit notes when you learn something new\n- Delete notes you no longer need\n\nTip: Use the "New Note" button to add your own note.',
        createdAt: yesterday,
        updatedAt: yesterday
      },
      {
        id: uid(),
        title: 'Algebra: Quick Revision',
        subjectId: subjects[0].id,
        content:
          'Key reminders:\n1. Keep both sides of an equation balanced.\n2. Combine like terms before solving.\n3. Check the answer by substituting it back.\n\nExample: 2x + 6 = 14\n2x = 8\nx = 4',
        createdAt: earlier,
        updatedAt: earlier
      },
      {
        id: uid(),
        title: 'Photosynthesis Summary',
        subjectId: subjects[1].id,
        content:
          'Photosynthesis is the process by which green plants make food using sunlight.\n\nEquation:\nCarbon dioxide + Water + Sunlight -> Glucose + Oxygen\n\nImportant points:\n- Happens in chloroplasts\n- Chlorophyll absorbs light energy\n- Produces oxygen for living beings',
        createdAt: now,
        updatedAt: now
      }
    ];

    return {
      version: 1,
      subjects,
      notes,
      activeSubjectId: 'all',
      searchQuery: ''
    };
  };

  const loadData = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultData();
      const parsed = JSON.parse(raw);

      // Basic validation / fallback
      if (!parsed || typeof parsed !== 'object') return createDefaultData();
      if (!Array.isArray(parsed.subjects)) parsed.subjects = [];
      if (!Array.isArray(parsed.notes)) parsed.notes = [];
      if (typeof parsed.activeSubjectId !== 'string') parsed.activeSubjectId = 'all';
      if (typeof parsed.searchQuery !== 'string') parsed.searchQuery = '';

      // Clean notes that reference missing subjects
      const subjectIds = new Set(parsed.subjects.map((s) => s.id));
      parsed.notes = parsed.notes.map((n) => ({
        ...n,
        subjectId: subjectIds.has(n.subjectId) ? n.subjectId : null
      }));

      // If active subject no longer exists, reset
      if (parsed.activeSubjectId !== 'all' && !subjectIds.has(parsed.activeSubjectId)) {
        parsed.activeSubjectId = 'all';
      }

      return parsed;
    } catch (err) {
      console.warn('Could not load saved data. Using defaults.', err);
      return createDefaultData();
    }
  };

  const saveData = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not save data to localStorage.', err);
      showToast('Could not save locally in this browser.', 'error');
    }
  };

  // ---------- State ----------
  const state = loadData();

  // UI-only state (not persisted)
  const ui = {
    editingNoteId: null,
    editingSubjectId: null,
    confirmAction: null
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

    // Toast
    toastContainer: document.getElementById('toastContainer')
  };

  // ---------- Rendering ----------
  function getActiveSubject() {
    if (state.activeSubjectId === 'all') return null;
    return state.subjects.find((s) => s.id === state.activeSubjectId) || null;
  }

  function getVisibleNotes() {
    const query = state.searchQuery.trim().toLowerCase();
    let notes = [...state.notes];

    // Filter by subject
    if (state.activeSubjectId !== 'all') {
      notes = notes.filter((n) => n.subjectId === state.activeSubjectId);
    }

    // Search
    if (query) {
      notes = notes.filter((n) => {
        const title = (n.title || '').toLowerCase();
        const content = (n.content || '').toLowerCase();
        const subject = getSubjectLabel(n.subjectId, state.subjects).toLowerCase();
        return title.includes(query) || content.includes(query) || subject.includes(query);
      });
    }

    // Sort newest first
    notes.sort((a, b) => {
      const da = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const db = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return db - da;
    });

    return notes;
  }

  function renderSubjects() {
    const counts = {};
    state.subjects.forEach((s) => { counts[s.id] = 0; });
    state.notes.forEach((n) => {
      if (n.subjectId && counts[n.subjectId] !== undefined) {
        counts[n.subjectId] += 1;
      }
    });

    els.allNotesCount.textContent = String(state.notes.length);
    els.allNotesBtn.classList.toggle('active', state.activeSubjectId === 'all');

    if (state.subjects.length === 0) {
      els.subjectList.innerHTML = `
        <li class="subject-empty">
          <div style="padding: 14px 10px; font-size: 0.8rem; color: #8a96a8; line-height: 1.6;">
            No subjects yet. Create one to organize your notes.
          </div>
        </li>
      `;
      return;
    }

    els.subjectList.innerHTML = state.subjects
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map((subject) => {
        const isActive = state.activeSubjectId === subject.id;
        const count = counts[subject.id] || 0;
        return `
          <li class="subject-list-item" data-subject-id="${escapeHTML(subject.id)}">
            <button class="subject-item ${isActive ? 'active' : ''}" data-action="select-subject" data-subject-id="${escapeHTML(subject.id)}" title="${escapeHTML(subject.name)}">
              <span class="subject-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
              </span>
              <span class="subject-name">${escapeHTML(subject.name)}</span>
              <span class="subject-count">${count}</span>
            </button>
            <div class="subject-actions">
              <button class="subject-action-btn" data-action="edit-subject" data-subject-id="${escapeHTML(subject.id)}" aria-label="Rename ${escapeHTML(subject.name)}" title="Rename">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
              </button>
              <button class="subject-action-btn delete" data-action="delete-subject" data-subject-id="${escapeHTML(subject.id)}" aria-label="Delete ${escapeHTML(subject.name)}" title="Delete">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
              </button>
            </div>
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
      const t = new Date(note.updatedAt || note.createdAt || 0).getTime();
      return t > acc ? t : acc;
    }, 0);

    els.statRecent.textContent = latest ? formatDate(new Date(latest).toISOString()) : '—';
  }

  function renderHeader() {
    const active = getActiveSubject();
    const name = active ? active.name : 'All Notes';
    const query = state.searchQuery.trim();

    els.breadcrumbCurrent.textContent = name;
    els.notesHeading.textContent = query ? `Search results` : name;

    if (query) {
      const scope = active ? `in "${active.name}"` : 'in all notes';
      els.notesSubheading.textContent = `Showing matches for "${query}" ${scope}.`;
    } else if (active) {
      els.notesSubheading.textContent = `Notes saved under ${active.name}.`;
    } else {
      els.notesSubheading.textContent = 'All your study notes in one place.';
    }
  }

  function renderNotes() {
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
      } else if (active) {
        emptyTitle.textContent = `No notes in ${active.name}`;
        emptyText.textContent = 'Create a note for this subject to get started.';
        emptyBtn.textContent = 'Create a note';
        emptyBtn.dataset.action = 'new-note';
      } else {
        emptyTitle.textContent = 'No notes yet';
        emptyText.textContent = 'Create your first note to start building your study collection.';
        emptyBtn.textContent = 'Create a note';
        emptyBtn.dataset.action = 'new-note';
      }

      return;
    }

    els.emptyState.classList.remove('show');
    els.notesGrid.innerHTML = notes.map((note) => {
      const subjectName = getSubjectLabel(note.subjectId, state.subjects);
      const preview = note.content && note.content.trim() ? note.content : 'No content yet. Open this note to start writing.';
      const date = formatDate(note.updatedAt || note.createdAt);

      return `
        <article class="note-card" data-note-id="${escapeHTML(note.id)}" tabindex="0" role="button" aria-label="Open note ${escapeHTML(note.title || 'Untitled note')}">
          <div class="note-card-top">
            <span class="note-subject-badge" title="${escapeHTML(subjectName)}">
              <span class="badge-dot" aria-hidden="true"></span>
              ${escapeHTML(subjectName)}
            </span>
            <div class="note-card-actions">
              <button class="note-action-btn" data-action="edit-note" data-note-id="${escapeHTML(note.id)}" aria-label="Edit note" title="Edit">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
              </button>
              <button class="note-action-btn delete" data-action="delete-note" data-note-id="${escapeHTML(note.id)}" aria-label="Delete note" title="Delete">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
              </button>
            </div>
          </div>
          <h3 class="note-title">${escapeHTML(note.title || 'Untitled note')}</h3>
          <p class="note-preview">${escapeHTML(preview)}</p>
          <div class="note-footer">
            <span class="note-date">Updated ${escapeHTML(date)}</span>
            <span class="note-footer-hint">Click to open</span>
          </div>
        </article>
      `;
    }).join('');
  }

  function render() {
    renderSubjects();
    renderStats();
    renderHeader();
    renderNotes();
    syncSubjectSelect();
  }

  // ---------- Subject select (note modal) ----------
  function syncSubjectSelect(selectedId) {
    const current = selectedId !== undefined ? selectedId : els.noteSubjectSelect.value;
    const options = ['<option value="">No subject (General)</option>'];

    state.subjects
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .forEach((s) => {
        options.push(`<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)}</option>`);
      });

    els.noteSubjectSelect.innerHTML = options.join('');

    // Restore selection if possible
    if (current && state.subjects.some((s) => s.id === current)) {
      els.noteSubjectSelect.value = current;
    } else if (state.activeSubjectId !== 'all' && state.subjects.some((s) => s.id === state.activeSubjectId)) {
      // Default to active subject when creating a new note
      if (!ui.editingNoteId) {
        els.noteSubjectSelect.value = state.activeSubjectId;
      }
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
    // Only unlock scroll if no other modal is open
    if (!document.querySelector('.modal.show')) {
      document.body.style.overflow = '';
    }
  }

  function closeAllModals() {
    [els.noteModal, els.subjectModal, els.confirmModal].forEach(closeModal);
    ui.editingNoteId = null;
    ui.editingSubjectId = null;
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
    }, 3000);
  }

  // ---------- Note modal ----------
  function openNoteModal(noteId = null) {
    ui.editingNoteId = noteId;
    els.noteFormError.textContent = '';

    if (noteId) {
      const note = state.notes.find((n) => n.id === noteId);
      if (!note) {
        showToast('Note not found.', 'error');
        return;
      }
      els.noteModalEyebrow.textContent = 'Edit note';
      els.noteModalTitle.textContent = 'Edit your note';
      els.noteTitleInput.value = note.title || '';
      els.noteContentInput.value = note.content || '';
      syncSubjectSelect(note.subjectId || '');
      els.noteModalMeta.textContent = `Last updated: ${formatDateLong(note.updatedAt || note.createdAt)}`;
      els.saveNoteBtn.querySelector('span').textContent = 'Update note';
    } else {
      els.noteModalEyebrow.textContent = 'New note';
      els.noteModalTitle.textContent = 'Write your note';
      els.noteTitleInput.value = '';
      els.noteContentInput.value = '';
      syncSubjectSelect(state.activeSubjectId !== 'all' ? state.activeSubjectId : '');
      els.noteModalMeta.textContent = 'Tip: Use a clear title so you can find this note later.';
      els.saveNoteBtn.querySelector('span').textContent = 'Save note';
    }

    updateCharCount();
    openModal(els.noteModal);
    // Focus title after animation/frame
    requestAnimationFrame(() => els.noteTitleInput.focus());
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

  function saveNote() {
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

    const now = new Date().toISOString();

    if (ui.editingNoteId) {
      const note = state.notes.find((n) => n.id === ui.editingNoteId);
      if (!note) {
        showToast('Note not found.', 'error');
        closeNoteModal();
        return;
      }
      note.title = title;
      note.content = content;
      note.subjectId = subjectId;
      note.updatedAt = now;
      showToast('Note updated.', 'success');
    } else {
      state.notes.push({
        id: uid(),
        title,
        content,
        subjectId,
        createdAt: now,
        updatedAt: now
      });
      showToast('Note saved.', 'success');
    }

    saveData();
    render();
    closeNoteModal();
  }

  // ---------- Subject modal ----------
  function openSubjectModal(subjectId = null) {
    ui.editingSubjectId = subjectId;
    els.subjectFormError.textContent = '';

    if (subjectId) {
      const subject = state.subjects.find((s) => s.id === subjectId);
      if (!subject) {
        showToast('Subject not found.', 'error');
        return;
      }
      els.subjectModalEyebrow.textContent = 'Rename subject';
      els.subjectModalTitle.textContent = 'Rename subject folder';
      els.subjectNameInput.value = subject.name;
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

  function saveSubject() {
    const name = els.subjectNameInput.value.trim();

    if (!name) {
      els.subjectFormError.textContent = 'Please enter a subject name.';
      els.subjectNameInput.focus();
      return;
    }

    const normalized = name.toLowerCase();
    const duplicate = state.subjects.some((s) => {
      if (ui.editingSubjectId && s.id === ui.editingSubjectId) return false;
      return s.name.trim().toLowerCase() === normalized;
    });

    if (duplicate) {
      els.subjectFormError.textContent = 'A subject with this name already exists.';
      els.subjectNameInput.focus();
      return;
    }

    if (ui.editingSubjectId) {
      const subject = state.subjects.find((s) => s.id === ui.editingSubjectId);
      if (!subject) {
        showToast('Subject not found.', 'error');
        closeSubjectModal();
        return;
      }
      subject.name = name;
      showToast('Subject renamed.', 'success');
    } else {
      const newSubject = {
        id: uid(),
        name,
        createdAt: new Date().toISOString()
      };
      state.subjects.push(newSubject);
      // When creating a subject from scratch, select it to make the flow intuitive
      state.activeSubjectId = newSubject.id;
      showToast('Subject created.', 'success');
    }

    saveData();
    render();
    closeSubjectModal();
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

  function runConfirmAction() {
    if (typeof ui.confirmAction === 'function') {
      ui.confirmAction();
    }
    closeConfirmModal();
  }

  // ---------- Actions ----------
  function selectSubject(subjectId) {
    state.activeSubjectId = subjectId;
    saveData();
    render();
    closeSidebar();
  }

  function requestDeleteSubject(subjectId) {
    const subject = state.subjects.find((s) => s.id === subjectId);
    if (!subject) return;

    const noteCount = state.notes.filter((n) => n.subjectId === subjectId).length;
    const noteText = noteCount === 1 ? '1 note' : `${noteCount} notes`;
    const message = noteCount > 0
      ? `Delete "${subject.name}"? ${noteText} in this subject will be kept, but moved to General (no subject).`
      : `Delete "${subject.name}"? This subject folder will be removed.`;

    openConfirm({
      title: 'Delete subject',
      message,
      confirmLabel: 'Delete subject',
      onConfirm: () => {
        state.subjects = state.subjects.filter((s) => s.id !== subjectId);
        state.notes = state.notes.map((n) => {
          if (n.subjectId === subjectId) {
            return { ...n, subjectId: null, updatedAt: n.updatedAt || n.createdAt };
          }
          return n;
        });
        if (state.activeSubjectId === subjectId) {
          state.activeSubjectId = 'all';
        }
        saveData();
        render();
        showToast('Subject deleted.', 'success');
      }
    });
  }

  function requestDeleteNote(noteId) {
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return;

    openConfirm({
      title: 'Delete note',
      message: `Delete "${note.title || 'Untitled note'}"? This action cannot be undone.`,
      confirmLabel: 'Delete note',
      onConfirm: () => {
        state.notes = state.notes.filter((n) => n.id !== noteId);
        saveData();
        render();
        showToast('Note deleted.', 'success');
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
        openNoteModal(noteId);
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
      openNoteModal(card.dataset.noteId);
    }
  }

  function handleNoteGridKeydown(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    // Ignore when focused on an action button
    if (e.target.closest('[data-action]')) return;
    const card = e.target.closest('.note-card[data-note-id]');
    if (card) {
      e.preventDefault();
      openNoteModal(card.dataset.noteId);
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
      saveData();
      render();
      els.searchInput.focus();
      return;
    }
    openNoteModal();
  }

  // ---------- Search ----------
  const handleSearch = debounce((value) => {
    state.searchQuery = value;
    saveData();
    render();
  }, 180);

  // ---------- Global keyboard handling ----------
  function handleGlobalKeydown(e) {
    if (e.key === 'Escape') {
      // Close top-most modal first
      if (els.confirmModal.classList.contains('show')) {
        closeConfirmModal();
        return;
      }
      if (els.subjectModal.classList.contains('show')) {
        closeSubjectModal();
        return;
      }
      if (els.noteModal.classList.contains('show')) {
        closeNoteModal();
        return;
      }
      if (els.sidebar.classList.contains('open')) {
        closeSidebar();
        els.menuBtn.focus();
      }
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

    // New note buttons
    els.newNoteBtn.addEventListener('click', () => openNoteModal());
    els.heroNewNoteBtn.addEventListener('click', () => openNoteModal());
    els.emptyNewNoteBtn.addEventListener('click', handleEmptyStateClick);

    // Add subject buttons
    els.addSubjectBtn.addEventListener('click', () => openSubjectModal());
    els.heroAddSubjectBtn.addEventListener('click', () => openSubjectModal());

    // Notes grid (delegation)
    els.notesGrid.addEventListener('click', handleNoteGridClick);
    els.notesGrid.addEventListener('keydown', handleNoteGridKeydown);

    // Search
    els.searchInput.addEventListener('input', (e) => handleSearch(e.target.value));

    // Note modal
    els.closeNoteModalBtn.addEventListener('click', closeNoteModal);
    els.cancelNoteBtn.addEventListener('click', closeNoteModal);
    els.noteModalBackdrop.addEventListener('click', closeNoteModal);
    els.saveNoteBtn.addEventListener('click', saveNote);
    els.noteContentInput.addEventListener('input', updateCharCount);

    // Ctrl/Cmd + Enter to save note
    els.noteModal.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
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

    // Global
    document.addEventListener('keydown', handleGlobalKeydown);

    // Close sidebar when resizing to desktop
    window.addEventListener('resize', () => {
      if (window.innerWidth > 860) {
        closeSidebar();
      }
    });
  }

  // ---------- Init ----------
  function init() {
    // Restore search input
    els.searchInput.value = state.searchQuery || '';
    bindEvents();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
