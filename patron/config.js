/* Adresse du relais. Aucun secret ici : la clé Gemini et le code d'accès sont dans les secrets Supabase. */
window.ATELIER = { api: 'https://dqkitdqvcywktcfjydmu.supabase.co/functions/v1/atelier' };
if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
