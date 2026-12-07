/**
 * devotion.js
 * 12월 말씀 묵상: 인스타그램 피드처럼 옆으로 넘겨 읽는 화면
 * 본문은 기존 api/bible/get_word.php(장 단위)로 받아 절 범위만 잘라 씁니다.
 */

const WEEKS = [
  { theme: '예수님 안에 거하라' },
  { theme: '성령의 인도하심을 따르라' },
  { theme: '믿는 자가 되라' },
  { theme: '네가 나를 사랑하느냐' },
];

// [날짜, 주차(0~3), 책 번호, 장, [[시작절, 끝절], ...], 제목]
const PLAN = [
  ['2026-12-07', 0, 43, 15, [[1, 8]], '포도나무와 가지'],
  ['2026-12-08', 0, 43, 15, [[9, 17]], '종이 아니라 친구'],
  ['2026-12-09', 0, 19, 1, [[1, 6]], '시냇가에 심은 나무'],
  ['2026-12-10', 0, 48, 5, [[16, 26]], '성령의 열매'],
  ['2026-12-11', 0, 62, 2, [[24, 29]], '처음 들은 것이 너희 안에 거하면'],
  ['2026-12-12', 0, 62, 4, [[13, 21]], '사랑 안에 거하는 자'],
  ['2026-12-14', 1, 43, 14, [[15, 26]], '또 다른 보혜사'],
  ['2026-12-15', 1, 43, 16, [[7, 15]], '진리의 성령'],
  ['2026-12-16', 1, 45, 8, [[1, 17]], '육신이 아니라 영을 따라'],
  ['2026-12-17', 1, 46, 2, [[9, 16]], '깊은 것을 알게 하시는 성령'],
  ['2026-12-18', 1, 44, 16, [[6, 10]], '막으시는 것도 인도하심'],
  ['2026-12-19', 1, 44, 2, [[1, 21]], '성령이 오심'],
  ['2026-12-21', 2, 43, 20, [[19, 31]], '의심하던 도마'],
  ['2026-12-22', 2, 41, 9, [[14, 29]], '나의 믿음 없는 것을 도와주소서'],
  ['2026-12-23', 2, 58, 11, [[1, 6]], '믿음이란'],
  ['2026-12-24', 2, 42, 1, [[26, 38], [45, 45]], '말씀대로 이루어지리라'],
  ['2026-12-25', 2, 43, 1, [[1, 14]], '말씀이 육신이 되어 🎄'],
  ['2026-12-26', 2, 62, 5, [[1, 13]], '믿는 자에게 생명이 있다'],
  ['2026-12-28', 3, 42, 22, [[31, 34], [54, 62]], '베드로의 부인'],
  ['2026-12-29', 3, 43, 21, [[1, 14]], '다시 찾아오신 예수님'],
  ['2026-12-30', 3, 43, 21, [[15, 19]], '내 양을 먹이라'],
  ['2026-12-31', 3, 60, 5, [[1, 11]], '양 무리를 치라'],
].map(([date, week, book, ch, ranges, title]) => ({ date, week, book, ch, ranges, title }));

// 같은 굵기의 선 아이콘 (좋아요는 채우기로 켜짐 표시)
const ICONS = {
  heart: 'M12 20.3s-7.8-4.7-7.8-10.4A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.8 2.7c0 5.7-7.8 10.4-7.8 10.4z',
  comment: 'M20.6 11.6a8.6 8.6 0 0 1-12.5 7.6l-4.6 1.3 1.3-4.4a8.6 8.6 0 1 1 15.8-4.5z',
  share: 'M21.5 2.5 2.8 9.8l7.4 3.2 3.2 7.5zM10.2 13 21.5 2.5',
};
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
};
const iconBtn = (cls, name, label) => {
  const b = el('button', `ig-icon ${cls}`);
  b.setAttribute('aria-label', label);
  b.append(icon(name));
  return b;
};

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const VERSION = localStorage.getItem('bible_version') || 'woori';
const READ_KEY = 'devotion_read';
const LIKE_KEY = 'devotion_liked';
const readSet = new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]'));
const likeSet = new Set(JSON.parse(localStorage.getItem(LIKE_KEY) || '[]'));
const PICK_KEY = 'devotion_pick';
const picks = JSON.parse(localStorage.getItem(PICK_KEY) || '{}'); // { 날짜: { ref, text } }
const chapterCache = {};
let me = null; // 로그인한 사용자 (check_session)
let commentCounts = {};
let sheetPlan = null; // 댓글 시트가 열린 날의 계획

if (localStorage.getItem('bible_theme') === 'dark') document.documentElement.dataset.theme = 'dark';

// ── 헬퍼 ────────────────────────────────────────────────────

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const save = (key, set) => localStorage.setItem(key, JSON.stringify([...set]));
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dateLabel = (s) => {
  const d = new Date(s + 'T00:00:00');
  return { md: `${d.getMonth() + 1}/${d.getDate()}`, day: DAYS[d.getDay()], long: `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAYS[d.getDay()]})` };
};
const refText = (p) => `${BIBLE_BOOKS[p.book]} ${p.ch}:${p.ranges.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(', ')}`;

/** 절 목록을 카드 한 장에 들어갈 만큼 나눕니다 (글자 수 기준). */
function chunkVerses(verses, maxChars = 170) {
  const cards = [];
  let cur = [], len = 0;
  for (const v of verses) {
    if (cur.length && len + v.content.length > maxChars) { cards.push(cur); cur = []; len = 0; }
    cur.push(v);
    len += v.content.length;
  }
  if (cur.length) cards.push(cur);
  return cards;
}
console.assert(chunkVerses([{ content: 'a'.repeat(100) }, { content: 'b'.repeat(100) }, { content: 'c' }]).length === 2, 'chunkVerses');

async function loadVerses(p) {
  const key = `${p.book}_${p.ch}`;
  chapterCache[key] ??= fetch(`${API_BASE_URL}api/bible/get_word.php?book=${p.book}&start=${p.ch}&end=${p.ch}&version=${VERSION}`)
    .then((r) => r.json())
    .then((j) => (j.status === 'success' ? j.data : Promise.reject(new Error(j.message))));
  const all = await chapterCache[key];
  return all
    .filter((v) => p.ranges.some(([a, b]) => v.verse >= a && v.verse <= b))
    .sort((a, b) => a.verse - b.verse)
    .map((v) => ({ verse: v.verse, content: v.content || v.text || '' }));
}

// ── 스토리 줄 ────────────────────────────────────────────────

function renderStories() {
  const wrap = document.getElementById('stories');
  const today = todayStr();
  PLAN.forEach((p) => {
    const { md, day } = dateLabel(p.date);
    const b = el('button', 'ig-story');
    b.dataset.date = p.date;
    b.classList.toggle('is-read', readSet.has(p.date));
    b.classList.toggle('is-today', p.date === today);
    const ring = el('span', 'ig-story-ring');
    const avatar = el('span', `ig-story-avatar ig-wk w${p.week}`);
    avatar.append(el('b', null, md.split('/')[1]), el('small', null, day));
    ring.append(avatar);
    b.setAttribute('aria-label', `${dateLabel(p.date).long} ${refText(p)}`);
    b.append(ring, el('span', 'ig-story-label', p.date === today ? '오늘' : `${BIBLE_BOOKS[p.book]} ${p.ch}`));
    b.addEventListener('click', () => document.getElementById(`post-${p.date}`).scrollIntoView({ behavior: 'smooth', block: 'start' }));
    wrap.append(b);
  });
}

function markRead(date) {
  if (readSet.has(date)) return;
  readSet.add(date);
  save(READ_KEY, readSet);
  document.querySelector(`.ig-story[data-date="${date}"]`)?.classList.add('is-read');
}

// ── 피드 글 ──────────────────────────────────────────────────

function renderPost(p) {
  const w = WEEKS[p.week];
  const post = el('article', 'ig-post');
  post.id = `post-${p.date}`;

  const head = el('header', 'ig-post-head');
  const who = el('div', 'ig-post-who');
  who.append(el('strong', null, `${p.week + 1}주차 · ${w.theme}`), el('span', null, dateLabel(p.date).long));
  head.append(el('span', `ig-avatar ig-wk w${p.week}`, `${p.week + 1}주`), who);

  const frame = el('div', 'ig-frame');
  const track = el('div', 'ig-track');
  const counter = el('span', 'ig-counter');
  const heartPop = el('span', 'ig-heart-pop');
  heartPop.append(icon('heart'));
  frame.append(track, counter, heartPop);

  // 표지 카드
  const cover = el('section', `ig-card ig-cover w${p.week}`);
  cover.append(el('span', 'ig-cover-ref', refText(p)), el('h2', 'ig-cover-title', p.title), el('span', 'ig-cover-hint', '옆으로 넘겨서 읽고, 마음에 남는 구절을 톡! →'));
  track.append(cover);

  const dots = el('div', 'ig-dots');
  const actions = el('div', 'ig-actions');
  const likeBtn = iconBtn('ig-like', 'heart', '좋아요');
  likeBtn.classList.toggle('on', likeSet.has(p.date));
  actions.append(likeBtn);
  if (navigator.share) {
    const shareBtn = iconBtn('ig-share', 'share', '친구에게 공유');
    shareBtn.addEventListener('click', () => navigator.share({ title: p.title, text: `오늘의 말씀 · ${refText(p)} ${p.title}`, url: location.href }).catch(() => {}));
    actions.append(shareBtn);
  }
  const commentBtn = iconBtn('ig-comment-btn', 'comment', '댓글');
  commentBtn.addEventListener('click', () => openComments(p));
  actions.insertBefore(commentBtn, actions.children[1] || null);
  actions.append(dots);

  const caption = el('p', 'ig-caption');
  caption.append(el('strong', null, p.title + ' '), document.createTextNode(`${refText(p)} 말씀을 천천히 읽고, 마음에 남는 한 구절을 톡 눌러 골라 보세요.`));
  const tag = el('span', 'ig-tags', `#${BIBLE_BOOKS[p.book]} #${w.theme.replace(/\s/g, '')} #함온성`);

  // 고른 구절 표시 줄 → 누르면 그 구절을 붙여 댓글 쓰기
  const pickBar = el('button', 'ig-pickbar');
  pickBar.addEventListener('click', () => openComments(p));
  const renderPickBar = () => {
    const pick = picks[p.date];
    pickBar.hidden = !pick;
    if (pick) pickBar.textContent = `📌 ${pick.ref} 골랐어요 · 친구들과 나누기 ›`;
  };
  renderPickBar();

  const commentLink = el('button', 'ig-comment-link');
  commentLink.dataset.date = p.date;
  commentLink.addEventListener('click', () => openComments(p));
  renderCommentLink(commentLink);

  post.append(head, frame, actions, caption, tag, pickBar, commentLink);

  const togglePick = (line, v) => {
    const ref = `${BIBLE_BOOKS[p.book]} ${p.ch}:${v.verse}`;
    const same = picks[p.date]?.ref === ref;
    track.querySelectorAll('.picked').forEach((n) => n.classList.remove('picked'));
    if (same) delete picks[p.date];
    else {
      picks[p.date] = { ref, text: v.content };
      line.classList.add('picked');
    }
    localStorage.setItem(PICK_KEY, JSON.stringify(picks));
    renderPickBar();
  };

  const setLike = (on) => {
    on ? likeSet.add(p.date) : likeSet.delete(p.date);
    save(LIKE_KEY, likeSet);
    likeBtn.classList.toggle('on', on);
  };
  likeBtn.addEventListener('click', () => setLike(!likeSet.has(p.date)));
  frame.addEventListener('dblclick', (e) => {
    if (e.target.closest('.ig-verse')) return; // 말씀 카드는 톡 = 구절 고르기
    setLike(true);
    heartPop.classList.remove('pop');
    void heartPop.offsetWidth; // 애니메이션 다시 시작
    heartPop.classList.add('pop');
  });

  const sync = () => {
    const n = track.children.length;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    counter.textContent = `${i + 1}/${n}`;
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
    if (n > 1 && i === n - 1) markRead(p.date);
  };
  track.addEventListener('scroll', sync, { passive: true });

  post.load = async () => {
    try {
      const verses = await loadVerses(p);
      chunkVerses(verses).forEach((group) => {
        const card = el('section', 'ig-card ig-verse');
        group.forEach((v) => {
          const line = el('p');
          line.append(el('sup', null, v.verse), document.createTextNode(' ' + v.content));
          line.tabIndex = 0;
          line.setAttribute('role', 'button');
          if (picks[p.date]?.ref === `${BIBLE_BOOKS[p.book]} ${p.ch}:${v.verse}`) line.classList.add('picked');
          line.addEventListener('click', () => togglePick(line, v));
          line.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePick(line, v); } });
          card.append(line);
        });
        track.append(card);
      });
      const end = el('section', `ig-card ig-cover ig-end w${p.week}`);
      end.append(el('span', 'ig-cover-ref', '오늘의 질문'), el('h2', 'ig-cover-title', '오늘 말씀에서\n마음에 남은 한 구절은?'), el('span', 'ig-cover-hint', '말씀을 톡 누르면 📌 골라져요 · 여기를 두 번 톡톡 → 좋아요'));
      track.append(end);
    } catch {
      const err = el('section', 'ig-card ig-verse', '말씀을 불러오지 못했어요. 잠시 후 다시 열어 주세요.');
      track.append(err);
    }
    track.querySelectorAll('.ig-card').forEach(() => dots.append(el('i')));
    sync();
  };
  return post;
}

// ── 댓글 ────────────────────────────────────────────────────

const COMMENT_API = `${API_BASE_URL}api/devotion/comments.php`;
const $ = (id) => document.getElementById(id);

function renderCommentLink(link) {
  const n = commentCounts[link.dataset.date] || 0;
  link.textContent = n ? `댓글 ${n}개 모두 보기` : '첫 댓글을 남겨 보세요';
}

function timeAgo(s) {
  const sec = (Date.now() - new Date(s.replace(' ', 'T'))) / 1000;
  if (sec < 60) return '방금';
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  return `${Math.floor(sec / 86400)}일 전`;
}

function renderPickChip() {
  const chip = $('pickChip');
  const pick = picks[sheetPlan.date];
  chip.hidden = !pick;
  chip.textContent = '';
  if (!pick) return;
  const x = el('button', null, '✕');
  x.type = 'button';
  x.setAttribute('aria-label', '구절 빼기');
  x.addEventListener('click', () => { chip.hidden = true; chip.dataset.off = '1'; });
  chip.dataset.off = '';
  chip.append(el('span', null, `📌 ${pick.ref}  `), el('em', null, pick.text), x);
}

async function loadComments() {
  const list = $('commentList');
  list.textContent = '';
  if (!me) return;
  list.append(el('li', 'ig-comment-empty', '불러오는 중…'));
  try {
    const j = await fetch(`${COMMENT_API}?date=${sheetPlan.date}`, { credentials: 'include' }).then((r) => r.json());
    if (j.status !== 'success') throw new Error(j.message);
    list.textContent = '';
    if (!j.data.length) list.append(el('li', 'ig-comment-empty', '아직 댓글이 없어요. 첫 번째로 나눠 볼까요? 🙌'));
    j.data.forEach((c) => {
      const li = el('li', 'ig-comment');
      const body = el('div', 'ig-comment-body');
      const line = el('p');
      line.append(el('strong', null, c.name + ' '), document.createTextNode(c.content));
      body.append(line);
      if (c.verse_ref) {
        const q = el('blockquote', 'ig-comment-verse');
        q.append(el('b', null, `📌 ${c.verse_ref} `), document.createTextNode(c.verse_text || ''));
        body.append(q);
      }
      const meta = el('span', 'ig-comment-meta', timeAgo(c.created_at));
      if (c.canDelete) {
        const del = el('button', 'ig-comment-del', '삭제');
        del.addEventListener('click', () => deleteComment(c.id));
        meta.append(del);
      }
      body.append(meta);
      li.append(el('span', 'ig-comment-avatar', (c.name || '?').slice(-2)), body);
      list.append(li);
    });
    commentCounts[sheetPlan.date] = j.data.length;
    document.querySelectorAll(`.ig-comment-link[data-date="${sheetPlan.date}"]`).forEach(renderCommentLink);
  } catch (err) {
    list.textContent = '';
    list.append(el('li', 'ig-comment-empty', err.message || '댓글을 불러오지 못했어요.'));
  }
}

function openComments(p) {
  sheetPlan = p;
  $('sheetRef').textContent = `${dateLabel(p.date).long} · ${refText(p)}`;
  $('commentForm').hidden = !me;
  $('loginHint').hidden = !!me;
  renderPickChip();
  $('commentSheet').style.display = 'flex';
  document.body.style.overflow = 'hidden';
  loadComments();
}

function closeComments() {
  $('commentSheet').style.display = 'none';
  document.body.style.overflow = '';
}

async function deleteComment(id) {
  if (!confirm('이 댓글을 지울까요?')) return;
  const j = await fetch(COMMENT_API, {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', id }),
  }).then((r) => r.json()).catch(() => ({}));
  if (j.status !== 'success') alert(j.message || '지우지 못했어요.');
  loadComments();
}

// ── 로그인 ──────────────────────────────────────────────────

function renderMe() {
  const btn = $('loginOpen');
  btn.textContent = me ? `${me.name} 님` : '로그인';
  btn.classList.toggle('is-me', !!me);
}

function openLogin() {
  $('loginError').textContent = '';
  $('loginSheet').style.display = 'flex';
  document.body.style.overflow = 'hidden';
  $('loginUsername').focus();
}

function closeLogin() {
  $('loginSheet').style.display = 'none';
  if ($('commentSheet').style.display !== 'flex') document.body.style.overflow = '';
}

function setupLogin() {
  $('loginOpen').addEventListener('click', () => (me ? null : openLogin()));
  document.querySelectorAll('[data-login]').forEach((b) => b.addEventListener('click', openLogin));
  $('loginSheet').querySelector('.ig-sheet-close').addEventListener('click', closeLogin);
  $('loginSheet').addEventListener('click', (e) => { if (e.target.id === 'loginSheet') closeLogin(); });

  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || $('loginForm').querySelector('button[type="submit"]');
    btn.disabled = true;
    $('loginError').textContent = '';
    try {
      const j = await fetch(`${API_BASE_URL}api/auth/login.php`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: $('loginUsername').value.trim(), password: $('loginPassword').value }),
      }).then((r) => r.json());
      if (j.status !== 'success') throw new Error(j.message || '로그인에 실패했어요.');
      if (j.token) localStorage.setItem('api_token', j.token); // 메인 페이지와 같은 방식 (카카오 인앱 쿠키 유실 대비)
      me = j.user;
      $('loginForm').reset();
      renderMe();
      closeLogin();
      if (sheetPlan && $('commentSheet').style.display === 'flex') openComments(sheetPlan);
    } catch (err) {
      $('loginError').textContent = err.message || '로그인 중 오류가 났어요.';
    } finally {
      btn.disabled = false;
    }
  });
}

function setupComments() {
  setupLogin();
  $('sheetClose').addEventListener('click', closeComments);
  $('commentSheet').addEventListener('click', (e) => { if (e.target.id === 'commentSheet') closeComments(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('loginSheet').style.display === 'flex') closeLogin();
    else closeComments();
  });

  $('commentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('commentInput');
    const content = input.value.trim();
    if (!content) return input.focus();
    const btn = e.submitter || $('commentForm').querySelector('button[type="submit"]');
    btn.disabled = true;
    const pick = $('pickChip').dataset.off ? null : picks[sheetPlan.date];
    try {
      const j = await fetch(COMMENT_API, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: sheetPlan.date, content, verse_ref: pick?.ref || '', verse_text: pick?.text || '' }),
      }).then((r) => r.json());
      if (j.status !== 'success') throw new Error(j.message);
      input.value = '';
      await loadComments();
      $('commentList').lastElementChild?.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      alert(err.message || '댓글을 올리지 못했어요.');
    } finally {
      btn.disabled = false;
    }
  });

  fetch(`${API_BASE_URL}api/auth/check_session.php`, { credentials: 'include' })
    .then((r) => r.json()).then((j) => { me = j.isLoggedIn ? j.user : null; renderMe(); }).catch(() => {});
  fetch(`${COMMENT_API}?counts=1`, { credentials: 'include' })
    .then((r) => r.json())
    .then((j) => {
      commentCounts = j.data || {};
      document.querySelectorAll('.ig-comment-link').forEach(renderCommentLink);
    }).catch(() => {});
}

// ── 시작 ────────────────────────────────────────────────────

function init() {
  setupComments();
  renderStories();
  const feed = document.getElementById('feed');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      e.target.load();
    });
  }, { rootMargin: '800px 0px' });

  // 피드 순서: 오늘(또는 다음 묵상일) → 앞으로 읽을 날(미리 읽기) → 지난 말씀(최근 순)
  // 오늘 글이 늘 맨 위라 스크롤 없이도 위쪽 날짜 줄이 보임
  const today = todayStr();
  const upcoming = PLAN.filter((p) => p.date >= today);
  const past = PLAN.filter((p) => p.date < today).reverse();
  const add = (p) => {
    const post = renderPost(p);
    feed.append(post);
    io.observe(post);
  };
  upcoming.forEach(add);
  if (past.length) {
    feed.append(el('h2', 'ig-divider', '지난 말씀'));
    past.forEach(add);
  }

  const target = upcoming[0] || past[0];
  document.querySelector(`.ig-story[data-date="${target.date}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

init();
