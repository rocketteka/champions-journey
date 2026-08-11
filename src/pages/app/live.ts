import { mountAppPage, initPwa } from '@/app/app-engine';
import {
  joinLiveSession,
  lmsJoinUrl,
  lmsLiveUrl,
  lmsTeacherLessonsUrl,
  storeParticipantSession,
} from '@/core/lms';

declare global {
  interface Window {
    cjLiveSubmit?: () => Promise<void>;
    cjLiveOpenLms?: () => void;
    cjOpenTeacherLive?: () => void;
  }
}

mountAppPage({ route: 'live', screenClass: 'live' });
initPwa();

window.cjLiveOpenLms = () => {
  const lang = localStorage.getItem('cj_lang') || 'ru';
  window.location.href = lmsJoinUrl(lang);
};

window.cjOpenTeacherLive = () => {
  const lang = localStorage.getItem('cj_lang') || 'ru';
  window.location.href = lmsTeacherLessonsUrl(lang);
};

window.cjLiveSubmit = async () => {
  const codeEl = document.getElementById('cj_live_code') as HTMLInputElement | null;
  const nameEl = document.getElementById('cj_live_name') as HTMLInputElement | null;
  const errEl = document.getElementById('cj_live_err');
  const btn = document.getElementById('cj_live_btn') as HTMLButtonElement | null;
  const lang = localStorage.getItem('cj_lang') || 'ru';
  if (!codeEl || !nameEl) return;

  const code = codeEl.value.trim().toUpperCase();
  const name = nameEl.value.trim();
  if (errEl) errEl.textContent = '';

  if (code.length < 4 || !name) {
    if (errEl) {
      errEl.textContent =
        lang === 'en'
          ? 'Enter code and name'
          : lang === 'kk'
            ? 'Код пен атты енгізіңіз'
            : 'Введите код и имя';
    }
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = lang === 'en' ? 'Joining…' : lang === 'kk' ? 'Кіру…' : 'Вход…';
  }

  try {
    const result = await joinLiveSession(code, name);
    storeParticipantSession(result);
    window.location.href = lmsLiveUrl(result.sessionId, lang, result.participantToken);
  } catch {
    if (errEl) {
      errEl.textContent =
        lang === 'en'
          ? 'Session not found or already ended'
          : lang === 'kk'
            ? 'Сессия табылмады немесе аяқталған'
            : 'Сессия не найдена или уже завершена';
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent =
        lang === 'en' ? 'Join workbook' : lang === 'kk' ? 'Дәптерге кіру' : 'Войти в тетрадь';
    }
  }
};

queueMicrotask(() => {
  const codeEl = document.getElementById('cj_live_code');
  codeEl?.addEventListener('input', () => {
    const el = codeEl as HTMLInputElement;
    el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });
});
