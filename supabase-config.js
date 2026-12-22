/**
 * Uday Project - Supabase public configuration
 * ---------------------------------------------
 * SAFE TO EXPOSE: only your Project URL and Publishable (anon) key belong here.
 * NEVER put a service_role / secret key in browser files.
 *
 * Your existing database is preserved as-is:
 *   - subjects.id and notes.id are bigint identity columns
 *   - admin_users is managed by your existing RLS policies (not queried here)
 *
 * Fill in the three placeholders below, then save this file.
 */

export const SUPABASE_CONFIG = {
  // Example: "https://abcdefghijklmnop.supabase.co"
  url: 'https://qjpbdxkfenywyvdwkyjy.supabase.co/rest/v1/',

  // Example: "sb_publishable_..." (or the older "eyJ..." anon public key)
  publishableKey: 'sb_publishable_TjMMH4pFvrrxF31Dt1J0HQ_HVqm0GTS',

  // UUID of your existing admin user from Supabase Authentication -> Users
  // (the same UUID your admin_users / RLS policies refer to).
  adminUserId: '395140ec-08f3-47be-a1c7-7c6eaf8c9ee1',

  // Column names of your EXISTING tables. Change only if yours differ.
  columns: {
    subjectsTable: 'subjects',
    notesTable: 'notes',
    subjectId: 'id',
    subjectName: 'name',
    noteId: 'id',
    noteTitle: 'title',
    noteContent: 'content',
    noteSubjectId: 'subject_id',
    publish: 'is_published',
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  }
};

/** Returns true once the URL and publishable key have been filled in. */
export function isSupabaseConfigured() {
  const { url, publishableKey } = SUPABASE_CONFIG;
  return (
    Boolean(url) &&
    Boolean(publishableKey) &&
    !url.startsWith('YOUR_') &&
    !publishableKey.startsWith('YOUR_')
  );
}
