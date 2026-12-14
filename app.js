/* Aster 4K Multi-Plane 2.5D Parallax Engine & Interactive Modals */

(() => {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const IS_SCREENSHOT = params.get('screenshot') === '1';
  const PARAM_P = params.has('p') ? clamp01(Number(params.get('p'))) : null;
  const FORCE_REDUCED = params.get('reducedMotion') === '1';
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

  const isReducedMotion = () => FORCE_REDUCED || reducedQuery.matches;

  if (IS_SCREENSHOT) {
    document.body.classList.add('screenshot-mode');
  }

  function clamp01(v) {
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function remap(v, a, b) {
    if (b === a) return v >= b ? 1 : 0;
    return clamp01((v - a) / (b - a));
  }

  function smoothstep(t) {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function beatOpacity(p, inStart, inEnd, outStart, outEnd) {
    if (p < inStart || p > outEnd) return 0;
    if (p < inEnd) return smoothstep(remap(p, inStart, inEnd));
    if (p > outStart) return 1 - smoothstep(remap(p, outStart, outEnd));
    return 1;
  }

  // DOM references
  const loader = document.getElementById('stage-loader');
  const header = document.getElementById('corner-header');
  const brandHome = document.getElementById('brand-home');
  const scrollTrack = document.getElementById('scroll-track');

  const scenes = {
    1: document.getElementById('scene-1'),
    2: document.getElementById('scene-2'),
    3: document.getElementById('scene-3'),
    4: document.getElementById('scene-4'),
    5: document.getElementById('scene-5'),
  };

  const layers = {
    s1Scene: document.getElementById('s1-scene'),
    s1Mid: document.getElementById('s1-mid'),
    s1Near: document.getElementById('s1-near'),
    coverLockup: document.getElementById('cover-lockup'),

    s2Scene: document.getElementById('s2-scene'),
    s2Mid: document.getElementById('s2-mid'),
    s2Near: document.getElementById('s2-near'),

    s3Scene: document.getElementById('s3-scene'),
    s3Mid: document.getElementById('s3-mid'),
    s3Near: document.getElementById('s3-near'),

    s4Scene: document.getElementById('s4-scene'),
    s4Mid: document.getElementById('s4-mid'),
    s4Near: document.getElementById('s4-near'),

    s5Scene: document.getElementById('s5-scene'),
    s5Mid: document.getElementById('s5-mid'),
    s5Near: document.getElementById('s5-near'),

    wipeT1: document.getElementById('wipe-t1'),
    wipeT2: document.getElementById('wipe-t2'),
    wipeT3Left: document.getElementById('wipe-t3-left'),
    wipeT3Right: document.getElementById('wipe-t3-right'),
    wipeT4: document.getElementById('wipe-t4'),
  };

  const beats = {
    1: document.getElementById('beat-1'),
    2: document.getElementById('beat-2'),
    3: document.getElementById('beat-3'),
    4: document.getElementById('beat-4'),
    5: document.getElementById('beat-5'),
  };

  const cinemaChapter = document.getElementById('cinema-chapter');
  const cinemaScreen = document.getElementById('cinema-screen');
  const filmVideo = document.getElementById('launch-film-video');
  const soundPill = document.getElementById('cinema-sound-pill');
  const playBtn = document.getElementById('cinema-play-btn');
  const muteBtn = document.getElementById('cinema-mute-btn');
  const scrubber = document.getElementById('cinema-scrubber');
  const progressBar = document.getElementById('cinema-progress');
  const timeEl = document.getElementById('cinema-time');
  const fsBtn = document.getElementById('cinema-fs-btn');

  // Transition windows (with dedicated inline borderless cinema chapter between Scene 4 and Finale)
  const T1 = [0.172, 0.232];
  const T2 = [0.348, 0.408];
  const T3 = [0.522, 0.590];
  const FILM_IN = [0.692, 0.724];
  const T4 = [0.842, 0.902];

  // Pointer parallax state (opposing near/mid vs scene; disabled on coarse / reduced motion)
  let ptrTargetX = 0;
  let ptrTargetY = 0;
  let ptrX = 0;
  let ptrY = 0;

  if (!coarsePointer && !IS_SCREENSHOT) {
    window.addEventListener(
      'pointermove',
      (e) => {
        ptrTargetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        ptrTargetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      },
      { passive: true }
    );
    window.addEventListener('pointerleave', () => {
      ptrTargetX = 0;
      ptrTargetY = 0;
    });
  }

  function setSceneState(sceneEl, active, zIndex, clipPath) {
    if (active) {
      sceneEl.classList.add('is-active');
      sceneEl.style.zIndex = String(zIndex);
      sceneEl.style.clipPath = clipPath || 'none';
    } else {
      sceneEl.classList.remove('is-active');
      sceneEl.style.clipPath = 'none';
      // Clear filters & will-change on culled scene layers to free GPU surfaces
      for (const img of sceneEl.querySelectorAll('.layer')) {
        img.style.filter = 'none';
        img.style.willChange = 'auto';
      }
    }
  }

  function setWipeHidden(el) {
    el.style.visibility = 'hidden';
    el.style.willChange = 'auto';
  }

  function setBeat(el, op, dyPx, centered) {
    const visible = op > 0.01;
    el.classList.toggle('is-visible', visible);
    el.style.opacity = visible ? op.toFixed(4) : '0';
    if (visible) {
      el.style.transform = centered
        ? `translate3d(-50%, ${dyPx.toFixed(1)}px, 0)`
        : `translate3d(0, ${dyPx.toFixed(1)}px, 0)`;
    }
  }

  // Pure reversible render function of scroll progress p in [0, 1]
  function render(p) {
    const reduced = isReducedMotion();
    const motion = reduced ? 0 : 1;
    const px = reduced || IS_SCREENSHOT ? 0 : ptrX;
    const py = reduced || IS_SCREENSHOT ? 0 : ptrY;

    // 1. Bar-free corner header: hidden at p = 0, revealed cleanly after cover scroll begins
    const showHeader = p > 0.055;
    header.classList.toggle('is-visible', showHeader);
    if (showHeader) {
      header.removeAttribute('inert');
    } else {
      header.setAttribute('inert', '');
    }

    // 2. Determine active scenes strictly inside their wipe / curtain windows (zero pre-activation flash)
    const s1Active = p < T1[1];
    const s2Active = p >= T1[0] && p < T2[1];
    const s3Active = p >= T2[0] && p < T3[0] + (T3[1] - T3[0]) * 0.5;
    const s4Active = p >= T3[0] + (T3[1] - T3[0]) * 0.5 && p < FILM_IN[1] + 0.01;
    const s5Active = p >= T4[0];

    // Transition 1: Right -> Left walnut bookcase column (solid spine: 39.04%..60.96%, center 50%)
    let s2Clip = 'none';
    if (p >= T1[0] && p < T1[1]) {
      const t = smoothstep(remap(p, T1[0], T1[1]));
      const tx = lerp(70, -70, t);
      const seamPct = clamp(50 + tx, 0, 100);
      s2Clip = `inset(0 0 0 ${seamPct.toFixed(3)}%)`;
      layers.wipeT1.style.visibility = 'visible';
      layers.wipeT1.style.willChange = 'transform';
      layers.wipeT1.style.transform = `translate3d(${tx.toFixed(3)}%, 0, 0) scale(1.04)`;
    } else {
      setWipeHidden(layers.wipeT1);
    }

    // Transition 2: Bottom -> Top horizontal skylight beam (solid band: 35.51%..66.57%, center 51%)
    let s3Clip = 'none';
    if (p >= T2[0] && p < T2[1]) {
      const t = smoothstep(remap(p, T2[0], T2[1]));
      const ty = lerp(70, -70, t);
      const seamPct = clamp(51 + ty, 0, 100);
      s3Clip = `inset(${seamPct.toFixed(3)}% 0 0 0)`;
      layers.wipeT2.style.visibility = 'visible';
      layers.wipeT2.style.willChange = 'transform';
      layers.wipeT2.style.transform = `translate3d(0, ${ty.toFixed(3)}%, 0) scale(1.04)`;
    } else {
      setWipeHidden(layers.wipeT2);
    }

    // Transition 3: Symmetrical midnight-velvet theater curtains close -> swap -> part wide offscreen
    if (p >= T3[0] && p < T3[1]) {
      const t = remap(p, T3[0], T3[1]);
      let closeAmt;
      if (t < 0.44) {
        closeAmt = smoothstep(t / 0.44);
      } else if (t <= 0.56) {
        closeAmt = 1;
      } else {
        closeAmt = 1 - smoothstep((t - 0.56) / 0.44);
      }
      // Each curtain covers ~29.6% raw width; scaleX(1.88) -> ~55.5% so closed state overlaps solidly at center
      const leftTx = lerp(-105, 0, closeAmt);
      const rightTx = lerp(105, 0, closeAmt);
      layers.wipeT3Left.style.visibility = 'visible';
      layers.wipeT3Right.style.visibility = 'visible';
      layers.wipeT3Left.style.willChange = 'transform';
      layers.wipeT3Right.style.willChange = 'transform';
      layers.wipeT3Left.style.transform = `translate3d(${leftTx.toFixed(3)}%, 0, 0) scaleX(1.88)`;
      layers.wipeT3Right.style.transform = `translate3d(${rightTx.toFixed(3)}%, 0, 0) scaleX(1.88)`;
    } else {
      setWipeHidden(layers.wipeT3Left);
      setWipeHidden(layers.wipeT3Right);
    }

    // Transition 4: Left -> Right dark slate observatory dome pier (solid spine: 39.04%..60.96%, center 50%)
    let s5Clip = 'none';
    if (p >= T4[0] && p < T4[1]) {
      const t = smoothstep(remap(p, T4[0], T4[1]));
      const tx = lerp(-70, 70, t);
      const seamFromRight = clamp(100 - (50 + tx), 0, 100);
      s5Clip = `inset(0 ${seamFromRight.toFixed(3)}% 0 0)`;
      layers.wipeT4.style.visibility = 'visible';
      layers.wipeT4.style.willChange = 'transform';
      layers.wipeT4.style.transform = `translate3d(${tx.toFixed(3)}%, 0, 0) scaleX(-1.04) scaleY(1.04)`;
    } else {
      setWipeHidden(layers.wipeT4);
    }

    // Apply strict scene activation & clipping
    setSceneState(scenes[1], s1Active, 1, 'none');
    setSceneState(scenes[2], s2Active, 2, s2Clip);
    setSceneState(scenes[3], s3Active, 3, s3Clip);
    setSceneState(scenes[4], s4Active, 4, 'none');
    setSceneState(scenes[5], s5Active, 5, s5Clip);

    // 3. Within-scene 3-plane parallax transforms (asymmetric edge-clamp keeps bled edges offscreen)
    if (s1Active) {
      const u = remap(p, 0, T1[1]);
      // Base plate gentle zoom-in
      const sc1 = 1.03 + 0.08 * u * motion;
      const sx1 = (-1.6 * u + px * 0.65) * motion;
      const sy1 = (-1.2 * u + py * 0.45) * motion;
      layers.s1Scene.style.transform = `translate3d(${sx1.toFixed(2)}%, ${sy1.toFixed(2)}%, 0) scale(${sc1.toFixed(4)})`;

      // Cover Z-sandwiched title drifts upward & fades out smoothly as scrolling begins
      const coverFade = 1 - smoothstep(remap(p, 0.018, 0.072));
      layers.coverLockup.style.opacity = coverFade.toFixed(4);
      layers.coverLockup.style.visibility = coverFade > 0.01 ? 'visible' : 'hidden';
      const titleDy = (-22 * smoothstep(remap(p, 0.004, 0.08)) + py * -0.9) * motion;
      const titleDx = (px * -0.9) * motion;
      layers.coverLockup.style.transform = `translate(-50%, -50%) translate3d(${titleDx.toFixed(2)}%, ${titleDy.toFixed(2)}%, 0)`;

      // z-mid brass astrolabe (anchored bottom): stays solidly grounded on its basalt plinth while drifting gently
      const midPush = lerp(0, 5.2, smoothstep(remap(p, 0.025, 0.16))) * motion;
      const midTx = (-2.0 * u - px * 1.4) * motion;
      const midTy = clamp(midPush - py * 0.85 * motion, 0, 14);
      const midSc = 1.02 + 0.05 * u * motion;
      layers.s1Mid.style.transform = `translate3d(${midTx.toFixed(2)}%, ${midTy.toFixed(2)}%, 0) scale(${midSc.toFixed(4)})`;

      // z-near stone arch & cedar (anchored left/top/bottom): drifts left outward faster + subtle optical defocus
      const nearTx = clamp((-9.5 * u - px * 2.2) * motion, -28, 0);
      const nearTy = (-1.4 * u - py * 1.2) * motion;
      const nearSc = 1.04 + 0.08 * u * motion;
      layers.s1Near.style.transform = `translate3d(${nearTx.toFixed(2)}%, ${nearTy.toFixed(2)}%, 0) scale(${nearSc.toFixed(4)})`;
      const nearBlur = u > 0.05 && motion ? clamp(u * 2.2, 0, 2.2) : 0;
      layers.s1Near.style.filter = nearBlur > 0.08 ? `blur(${nearBlur.toFixed(2)}px)` : 'none';
    }

    if (s2Active) {
      const u = remap(p, T1[0], T2[1]);
      const sc = 1.04 + 0.07 * u * motion;
      const sx = (1.5 - 3.2 * u + px * 0.6) * motion;
      const sy = (-1.5 * u + py * 0.45) * motion;
      layers.s2Scene.style.transform = `translate3d(${sx.toFixed(2)}%, ${sy.toFixed(2)}%, 0) scale(${sc.toFixed(4)})`;

      // z-mid open book & teacup (anchored left, bottom): outward tuck allowed (-tx, +ty)
      const midTx = clamp((-4.5 * u - px * 1.3) * motion, -20, 0);
      const midTy = clamp((2.0 + 6.5 * u - py * 0.9) * motion, 0, 22);
      layers.s2Mid.style.transform = `translate3d(${midTx.toFixed(2)}%, ${midTy.toFixed(2)}%, 0) scale(${(1.03 + 0.05 * u * motion).toFixed(4)})`;

      // z-near right bookcase edge (anchored right, top, bottom): outward tuck allowed (+tx >= 0)
      const nearTx = clamp((1.5 + 8.5 * u - px * 2.1) * motion, 0, 26);
      const nearTy = (-2.2 * u - py * 1.1) * motion;
      layers.s2Near.style.transform = `translate3d(${nearTx.toFixed(2)}%, ${nearTy.toFixed(2)}%, 0) scale(${(1.04 + 0.07 * u * motion).toFixed(4)})`;
    }

    if (s3Active) {
      const u = remap(p, T2[0], T3[1]);
      const isMobile = window.innerWidth <= 768;
      const sc = (isMobile ? 1.12 : 1.04) + 0.07 * u * motion;
      const mobilePanX = isMobile ? -19 : 0;
      const mobilePanY = isMobile ? 7.5 : 0;
      const sx = mobilePanX + (-1.2 + 2.6 * u + px * 0.65) * motion;
      const sy = mobilePanY + (1.2 - 2.4 * u + py * 0.45) * motion;
      layers.s3Scene.style.transform = `translate3d(${sx.toFixed(2)}%, ${sy.toFixed(2)}%, 0) scale(${sc.toFixed(4)})`;

      // z-mid bottom-left stone pier & twin brass lanterns (anchored left, bottom)
      const midTx = isMobile
        ? clamp((18 - 3.5 * u) * motion + 18 * (1 - motion), 0, 24)
        : clamp((-5.5 * u - px * 1.4) * motion, -22, 0);
      const midTy = clamp((1.8 + 5.8 * u - py * 0.9) * motion, 0, 20);
      layers.s3Mid.style.transform = `translate3d(${midTx.toFixed(2)}%, ${midTy.toFixed(2)}%, 0) scale(${(1.03 + 0.05 * u * motion).toFixed(4)})`;

      // z-near left iron telescope & pine needles (anchored left, top, bottom)
      const nearTx = clamp((-1.2 - 9.2 * u - px * 2.2) * motion, -26, 0);
      const nearTy = (-2.0 * u - py * 1.2) * motion;
      layers.s3Near.style.transform = `translate3d(${nearTx.toFixed(2)}%, ${nearTy.toFixed(2)}%, 0) scale(${(1.04 + 0.07 * u * motion).toFixed(4)})`;
    }

    if (s4Active) {
      const u = remap(p, T3[0], FILM_IN[1]);
      const pushIn = smoothstep(remap(p, FILM_IN[0], FILM_IN[1]));
      const sc = 1.04 + (0.06 * u + 0.10 * pushIn) * motion;
      const sx = (1.6 - 3.0 * u + px * 0.6) * motion;
      const sy = (-1.0 * u + py * 0.45) * motion;
      layers.s4Scene.style.transform = `translate3d(${sx.toFixed(2)}%, ${sy.toFixed(2)}%, 0) scale(${sc.toFixed(4)})`;

      // z-mid brass table & wax-sealed envelopes: shifted +9.5% downward so base bleeds cleanly off bottom
      const baseMidTy = 9.2;
      const midTx = clamp((-2.5 - 4.2 * u - px * 1.35) * motion, -20, 0);
      const midTy = baseMidTy + clamp((4.8 * u + 12 * pushIn - py * 0.85) * motion, 0, 26);
      layers.s4Mid.style.transform = `translate3d(${midTx.toFixed(2)}%, ${midTy.toFixed(2)}%, 0) scale(${(1.05 + 0.04 * u * motion).toFixed(4)})`;

      // z-near left 35mm projector hood & curtain (anchored left, top, bottom)
      const nearTx = clamp((-1.0 - 8.8 * u - 14 * pushIn - px * 2.2) * motion, -36, 0);
      const nearTy = (-1.8 * u - py * 1.2) * motion;
      layers.s4Near.style.transform = `translate3d(${nearTx.toFixed(2)}%, ${nearTy.toFixed(2)}%, 0) scale(${(1.04 + 0.07 * u * motion).toFixed(4)})`;
    }

    // Inline Borderless Cinema Screening Chapter (sits cleanly between Scene 4 & Transition 4)
    const cinemaOp = beatOpacity(p, FILM_IN[0], FILM_IN[1], 0.818, T4[0]);
    const cinemaVisible = cinemaOp > 0.01 && p < T4[0];
    cinemaChapter.classList.toggle('is-visible', cinemaVisible);
    cinemaChapter.style.opacity = cinemaVisible ? cinemaOp.toFixed(4) : '0';
    if (cinemaVisible) {
      const enterScale = lerp(0.96, 1, smoothstep(remap(p, FILM_IN[0], FILM_IN[1])));
      cinemaChapter.style.transform = motion ? `scale(${enterScale.toFixed(4)})` : 'none';
    }
    syncCinemaPlayback(p >= FILM_IN[1] - 0.005 && p <= 0.822);

    if (s5Active) {
      const u = remap(p, T4[0], 1.0);
      const sc = 1.03 + 0.07 * u * motion;
      const sx = (px * 0.65) * motion;
      const sy = (1.5 - 2.6 * u + py * 0.45) * motion;
      layers.s5Scene.style.transform = `translate3d(${sx.toFixed(2)}%, ${sy.toFixed(2)}%, 0) scale(${sc.toFixed(4)})`;

      // z-mid bottom-center brass armillary sphere (anchored bottom)
      const midTx = (-px * 1.35) * motion;
      const midTy = clamp((2.5 + 3.5 * (1 - u) - py * 0.85) * motion, 0, 18);
      layers.s5Mid.style.transform = `translate3d(${midTx.toFixed(2)}%, ${midTy.toFixed(2)}%, 0) scale(${(1.02 + 0.05 * u * motion).toFixed(4)})`;

      // z-near symmetrical pavilion glass mullions (anchored all outer borders): subtle zoom-out clearance
      const nearSc = 1.07 + 0.06 * u * motion;
      const nearTx = (-px * 2.0) * motion;
      const nearTy = (-py * 1.1) * motion;
      layers.s5Near.style.transform = `translate3d(${nearTx.toFixed(2)}%, ${nearTy.toFixed(2)}%, 0) scale(${nearSc.toFixed(4)})`;
      layers.s5Near.style.filter = 'none';
    }

    // 4. Chapter copy overlays (fade cleanly inside rest windows, never straddling wipes)
    const op1 = beatOpacity(p, 0.070, 0.098, 0.148, 0.170);
    const op2 = beatOpacity(p, 0.235, 0.262, 0.322, 0.345);
    const op3 = beatOpacity(p, 0.411, 0.438, 0.496, 0.519);
    const op4 = beatOpacity(p, 0.593, 0.618, 0.668, 0.690);
    const op5 = beatOpacity(p, 0.904, 0.934, 1.01, 1.02);

    setBeat(beats[1], op1, (1 - op1) * 16 * motion, false);
    setBeat(beats[2], op2, (1 - op2) * 16 * motion, false);
    setBeat(beats[3], op3, (1 - op3) * 16 * motion, false);
    setBeat(beats[4], op4, (1 - op4) * 16 * motion, false);
    setBeat(beats[5], op5, (1 - op5) * 18 * motion, window.innerWidth > 768);
  }

  // ==================== SCROLL TRACKING & RAF LOOP ====================
  function getScrollProgress() {
    if (PARAM_P !== null && IS_SCREENSHOT) return PARAM_P;
    const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
    return clamp01(window.scrollY / maxScroll);
  }

  let currentP = PARAM_P !== null ? PARAM_P : 0;
  let targetP = currentP;

  if (PARAM_P !== null && !IS_SCREENSHOT) {
    window.addEventListener('load', () => {
      const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
      window.scrollTo(0, Math.round(PARAM_P * maxScroll));
      currentP = PARAM_P;
      targetP = PARAM_P;
      render(currentP);
    });
  }

  window.addEventListener(
    'scroll',
    () => {
      if (IS_SCREENSHOT && PARAM_P !== null) return;
      targetP = getScrollProgress();
    },
    { passive: true }
  );

  window.addEventListener('resize', () => render(currentP));

  brandHome.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: isReducedMotion() ? 'auto' : 'smooth' });
  });

  function tick() {
    if (!IS_SCREENSHOT) {
      const ease = isReducedMotion() ? 1 : 0.085;
      currentP += (targetP - currentP) * ease;
      if (Math.abs(targetP - currentP) < 0.00005) currentP = targetP;

      ptrX += (ptrTargetX - ptrX) * 0.07;
      ptrY += (ptrTargetY - ptrY) * 0.07;
      render(currentP);
    }
    requestAnimationFrame(tick);
  }

  // ==================== BOOT READINESS & WARM DECODE ====================
  function waitImgReady(img) {
    return new Promise((resolve) => {
      if (img.complete && img.naturalWidth > 0) {
        resolve();
        return;
      }
      const done = () => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        resolve();
      };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
      setTimeout(done, 4500);
    });
  }

  async function boot() {
    render(currentP);

    if (IS_SCREENSHOT) {
      // Wait for all currently visible layer images + web fonts, then signal Playwright
      const activeImgs = Array.from(document.querySelectorAll('.scene.is-active img, .wipe-layer')).filter(
        (img) => getComputedStyle(img).visibility !== 'hidden'
      );
      await Promise.all(activeImgs.map(waitImgReady));
      await document.fonts.ready;
      render(currentP);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.body.id = 'screenshot-ready';
        });
      });
      return;
    }

    // Normal interactive boot: gate strictly on Beat-0 layers
    const beat0Imgs = [layers.s1Scene, layers.s1Mid, layers.s1Near];
    await Promise.all(beat0Imgs.map(waitImgReady));
    loader.classList.add('is-ready');
    requestAnimationFrame(tick);

    // Warm-decode offscreen 4K WebP textures in the background after Beat 0 boots
    const restImgs = Array.from(document.querySelectorAll('img.layer')).filter((img) => !beat0Imgs.includes(img));
    for (const img of restImgs) {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    }
  }

  // ==================== INLINE BORDERLESS CINEMA PLAYER ====================
  let inCinemaWindow = false;
  let userPausedFilm = false;
  let userEnabledSound = false;

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateCinemaUi() {
    if (!filmVideo) return;
    playBtn.textContent = filmVideo.paused ? '播放' : '暂停';
    muteBtn.textContent = filmVideo.muted ? '开启声音' : '静音';
    soundPill.classList.toggle('is-hidden', userEnabledSound && !filmVideo.muted && !filmVideo.paused);
    if (!filmVideo.paused && !filmVideo.muted) {
      soundPill.classList.add('is-hidden');
    } else if (filmVideo.paused) {
      soundPill.textContent = '点击播放概念短片';
      soundPill.classList.remove('is-hidden');
    } else {
      soundPill.textContent = '开启有声播放 · 从头观看';
      soundPill.classList.remove('is-hidden');
    }
    const dur = filmVideo.duration || 85;
    const pct = clamp01((filmVideo.currentTime || 0) / dur) * 100;
    progressBar.style.width = `${pct.toFixed(2)}%`;
    scrubber.setAttribute('aria-valuenow', String(Math.round(pct)));
    timeEl.textContent = `${formatTime(filmVideo.currentTime || 0)} / ${formatTime(dur)}`;
  }

  function syncCinemaPlayback(active) {
    if (!filmVideo || IS_SCREENSHOT) return;
    if (active && !inCinemaWindow) {
      inCinemaWindow = true;
      if (!userPausedFilm && !isReducedMotion()) {
        if (!userEnabledSound) filmVideo.muted = true;
        filmVideo.play().catch(() => {});
      }
      updateCinemaUi();
    } else if (!active && inCinemaWindow) {
      inCinemaWindow = false;
      if (!filmVideo.paused) filmVideo.pause();
      updateCinemaUi();
    }
  }

  function startFilmWithSound(restart) {
    if (!filmVideo) return;
    userEnabledSound = true;
    userPausedFilm = false;
    filmVideo.muted = false;
    if (restart) filmVideo.currentTime = 0;
    filmVideo.play().catch(() => {});
    updateCinemaUi();
  }

  if (filmVideo) {
    filmVideo.muted = true;
    filmVideo.addEventListener('timeupdate', updateCinemaUi);
    filmVideo.addEventListener('loadedmetadata', updateCinemaUi);
    filmVideo.addEventListener('play', updateCinemaUi);
    filmVideo.addEventListener('pause', updateCinemaUi);
    filmVideo.addEventListener('ended', () => {
      userPausedFilm = true;
      updateCinemaUi();
    });

    soundPill.addEventListener('click', (e) => {
      e.stopPropagation();
      startFilmWithSound(!filmVideo.paused && filmVideo.muted);
    });

    cinemaScreen.addEventListener('click', () => {
      if (filmVideo.paused) {
        startFilmWithSound(false);
      } else if (filmVideo.muted && !userEnabledSound) {
        startFilmWithSound(true);
      } else {
        userPausedFilm = true;
        filmVideo.pause();
      }
    });

    playBtn.addEventListener('click', () => {
      if (filmVideo.paused) {
        startFilmWithSound(false);
      } else {
        userPausedFilm = true;
        filmVideo.pause();
      }
    });

    muteBtn.addEventListener('click', () => {
      filmVideo.muted = !filmVideo.muted;
      if (!filmVideo.muted) userEnabledSound = true;
      updateCinemaUi();
    });

    scrubber.addEventListener('click', (e) => {
      const rect = scrubber.getBoundingClientRect();
      const ratio = clamp01((e.clientX - rect.left) / Math.max(1, rect.width));
      const dur = filmVideo.duration || 85;
      filmVideo.currentTime = ratio * dur;
      updateCinemaUi();
    });

    scrubber.addEventListener('keydown', (e) => {
      const dur = filmVideo.duration || 85;
      if (e.key === 'ArrowRight') filmVideo.currentTime = Math.min(dur, filmVideo.currentTime + 5);
      if (e.key === 'ArrowLeft') filmVideo.currentTime = Math.max(0, filmVideo.currentTime - 5);
      updateCinemaUi();
    });

    fsBtn.addEventListener('click', () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (cinemaScreen.requestFullscreen) {
        cinemaScreen.requestFullscreen().catch(() => {});
      } else if (filmVideo.webkitEnterFullscreen) {
        filmVideo.webkitEnterFullscreen();
      }
    });

    updateCinemaUi();
  }

  // Direct scroll jump to inline cinema stage (keeps startFilmWithSound inside click gesture!)
  document.querySelectorAll('[data-scroll-p]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pTarget = clamp01(Number(btn.getAttribute('data-scroll-p')));
      const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
      window.scrollTo({ top: Math.round(pTarget * maxScroll), behavior: 'auto' });
      targetP = pTarget;
      currentP = pTarget;
      render(currentP);
      startFilmWithSound(true);
    });
  });

  // ==================== NATIVE DIALOGS & INTERACTIVE BLIND REVEAL ====================
  function openDialogById(id) {
    const dlg = document.getElementById(id);
    if (!dlg || typeof dlg.showModal !== 'function') return;
    document.querySelectorAll('dialog.aster-dialog[open]').forEach((openDlg) => {
      if (openDlg !== dlg) openDlg.close();
    });
    if (filmVideo && !filmVideo.paused) filmVideo.pause();
    if (!dlg.open) dlg.showModal();
  }

  document.querySelectorAll('[data-open-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => openDialogById(btn.getAttribute('data-open-dialog')));
  });

  document.querySelectorAll('dialog.aster-dialog').forEach((dlg) => {
    dlg.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => dlg.close());
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  });

  // Didymos Blind Review Reveal simulator
  const PARTNER_PRESETS = [
    {
      score: 4.5,
      quote: '「September 响起的时候偷偷红了眼眶，还好一转头看见你也在笑。」',
    },
    {
      score: 5.0,
      quote: '「没有一句对白，却把两个人错过又祝福彼此的心情讲得清清楚楚。」',
    },
    {
      score: 3.5,
      quote: '「画面非常舒服，但我更偏爱现实一点的结局，散场后我们可以好好聊聊。」',
    },
    {
      score: 4.0,
      quote: '「海滩那一幕有点心酸，不过最后两个人在街头相视一笑的瞬间被治愈了。」',
    },
  ];

  let myRating = 5.0;
  let partnerIdx = 0;

  const starButtons = document.querySelectorAll('#my-star-picker .star-opt');
  const sealedState = document.getElementById('sealed-state');
  const revealedState = document.getElementById('revealed-state');
  const partnerScoreEl = document.getElementById('partner-score');
  const partnerQuoteEl = document.getElementById('partner-quote');
  const harmonyBanner = document.getElementById('harmony-banner');
  const harmonyTitle = document.getElementById('harmony-title');
  const harmonyDesc = document.getElementById('harmony-desc');
  const btnReveal = document.getElementById('btn-reveal-stars');
  const btnReroll = document.getElementById('btn-reroll-partner');

  function resetBlindReveal() {
    sealedState.hidden = false;
    revealedState.hidden = true;
    harmonyBanner.hidden = true;
    btnReveal.textContent = '保存并揭晓双星';
  }

  function computeHarmony(a, b) {
    const diff = Math.abs(a - b);
    if (diff === 0) {
      return ['双星同轨 · 满分默契', `你们都给出了 ${a.toFixed(1)} 星，这一次频率完全重合。`];
    }
    if (diff <= 0.5) {
      return ['双星同耀 · 心照不宣', `分差仅 ${diff.toFixed(1)} 星，你们在这部电影里听见了同一种回声。`];
    }
    if (diff <= 1.0) {
      return ['双星互映 · 温柔互补', `分差 ${diff.toFixed(1)} 星，刚刚好留出散场后散步聊天的余味。`];
    }
    return ['双星对照 · 各自精彩', `分差 ${diff.toFixed(1)} 星，截然不同的视角也是双人星空最珍贵的记录。`];
  }

  starButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      myRating = Number(btn.getAttribute('data-rating'));
      starButtons.forEach((b) => b.classList.toggle('active', b === btn));
      resetBlindReveal();
    });
  });

  btnReroll.addEventListener('click', () => {
    partnerIdx = (partnerIdx + 1) % PARTNER_PRESETS.length;
    resetBlindReveal();
  });

  btnReveal.addEventListener('click', () => {
    const preset = PARTNER_PRESETS[partnerIdx];
    partnerScoreEl.textContent = `${preset.score.toFixed(1)}★`;
    partnerQuoteEl.textContent = preset.quote;
    const [title, desc] = computeHarmony(myRating, preset.score);
    harmonyTitle.textContent = title;
    harmonyDesc.textContent = desc;
    sealedState.hidden = true;
    revealedState.hidden = false;
    harmonyBanner.hidden = false;
    btnReveal.textContent = '已记入双人星空';
  });

  // Waitlist form
  const waitlistForm = document.getElementById('waitlist-form');
  const waitlistEmail = document.getElementById('waitlist-email');
  const waitlistFeedback = document.getElementById('waitlist-feedback');

  waitlistForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = waitlistEmail.value.trim();
    if (!val) return;
    waitlistFeedback.textContent = `已登记 ${val}，开放新一轮 TestFlight 名额时会第一时间发出邀请。`;
    waitlistEmail.value = '';
  });

  boot();
})();
