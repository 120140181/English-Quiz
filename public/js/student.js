document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('[data-quiz-form]');
  const answerInput = document.querySelector('[data-selected-answer]');
  const countdown = document.querySelector('[data-countdown]');
  const progressFill = document.querySelector('[data-progress-fill]');
  const answerCards = document.querySelectorAll('[data-answer]');
  const submitBtn = document.querySelector('[data-submit-answer]');
  const rankingPanel = document.querySelector('[data-live-ranking]');
  const rankingStatus = document.querySelector('[data-ranking-status]');

// ===== Quiz "lock" mode =====
  // While a quiz is active, hide the main navbar and warn the student
  // if they try to leave the quiz (e.g. pressing the back button).
  // NOTE: Because each question uses a full-page form submit, we must
  // NOT show the leave-confirmation on those intentional navigations.
  const body = document.body;
  const isQuizLocked = Boolean(form);

  if (isQuizLocked) {
    body.classList.add('quiz-lock');

    // Warn when the student tries to go Back / reload, but ONLY for
    // actual attempts to leave the quiz — not when submitting an answer.
    window.addEventListener('beforeunload', (event) => {
      const viaSubmit = sessionStorage.getItem('quiz-submitting') === '1';
      if (viaSubmit) return; // allow normal answer submission to proceed
      event.preventDefault();
      event.returnValue = '';
    });

    // Mark that we are submitting an answer (intentional navigation),
    // so beforeunload doesn't block the full-page form POST on next question.
    if (form) {
      form.addEventListener('submit', () => {
        sessionStorage.setItem('quiz-submitting', '1');
      });
    }
  }

  if (progressFill) {
    progressFill.style.transition = 'width 0.5s ease';
  }

  // ===== Question fade-in on every load (including question changes) =====
  const sessionCard = document.querySelector('.quiz-session');
  if (sessionCard) {
    setTimeout(() => sessionCard.classList.add('is-in'), 50);
  }

  // ===== Ready-Set-Go countdown ONLY on the first question =====
  const countdownOverlay = document.querySelector('[data-countdown-overlay]');
  const countdownLabel = document.querySelector('[data-countdown-label]');
  const countdownNumber = document.querySelector('[data-countdown-number]');
  let quizUnlocked = Boolean(countdownOverlay) === false; // unlocked if no countdown

  const startQuizCountdown = () => {
    if (!countdownOverlay) return;

    // Lock interaction while countdown is running
    const block = (done) => {
      [...answerCards].forEach((card) => (card.style.pointerEvents = done ? '' : 'none'));
      if (submitBtn) submitBtn.disabled = true;
    };
    block(false);

    countdownOverlay.classList.add('is-active');
    let count = 3;
    const labels = ['READY?', 'SET?', 'GO!!'];
    countdownLabel.textContent = labels[0];
    countdownNumber.textContent = '3';
    countdownNumber.classList.remove('is-go');

    const tick = () => {
      count -= 1;
      if (count > 0) {
        countdownLabel.textContent = labels[3 - count];
        countdownNumber.textContent = String(count);
        countdownNumber.classList.remove('is-go');
        setTimeout(tick, 700);
      } else {
        // GO!
        countdownLabel.textContent = 'GO!!';
        countdownNumber.textContent = 'GO';
        countdownNumber.classList.add('is-go');
        setTimeout(() => {
          countdownOverlay.classList.remove('is-active');
          block(true);
          quizUnlocked = true;
          if (countdown && window.quizTimerStart) {
            // start the question timer now that countdown is done
            window.quizTimerStart();
          }
        }, 600);
      }
    };
    setTimeout(tick, 700);
  };

  // Expose a hook so the question countdown can be started after "GO"
  window.quizTimerStart = null;

  if (form && countdown) {
    const secondsPerQuestion = Number(countdown.dataset.seconds || 20);
    const timerLabel = countdown.querySelector('.timer-value') || countdown;

    const startQuestionTimer = () => {
      let secondsLeft = secondsPerQuestion;
      const renderCountdown = () => {
        timerLabel.textContent = `${secondsLeft} detik`;
        countdown.classList.toggle('is-urgent', secondsLeft <= 5);
      };
      renderCountdown();

      const timer = window.setInterval(() => {
        secondsLeft -= 1;
        renderCountdown();
        if (secondsLeft <= 0) {
          window.clearInterval(timer);
          if (quizUnlocked) {
            // mark as submitting so beforeunload doesn't prompt
            sessionStorage.setItem('quiz-submitting', '1');
            if (answerInput && !answerInput.value) {
              answerInput.value = '';
            }
            form.requestSubmit ? form.requestSubmit() : form.submit();
          }
        }
      }, 1000);
    };

window.quizTimerStart = startQuestionTimer;

    if (countdownOverlay) {
      // First question: wait for the Ready-Set-Go countdown to finish.
      startQuizCountdown();
    } else {
      // Subsequent questions have no overlay — start the timer immediately.
      quizUnlocked = true;
      startQuestionTimer();
    }
  }

  // Baris leaderboard dibangun dengan createElement + textContent, BUKAN
  // innerHTML: label berasal dari nama siswa, jadi markup HTML di nama
  // (termasuk data lama yang sudah tersimpan di database) harus tampil
  // sebagai teks biasa, tidak boleh dieksekusi browser siswa lain.
  const renderRanking = (ranking) => {
    if (!rankingPanel) {
      return;
    }

    rankingPanel.replaceChildren();

    if (!ranking.length) {
      const empty = document.createElement('div');
      empty.className = 'text-muted';
      empty.textContent = 'Belum ada ranking.';
      rankingPanel.appendChild(empty);
      return;
    }

    ranking.slice(0, 10).forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'ranking-item';

      const left = document.createElement('div');
      left.className = 'ranking-left';

      const position = document.createElement('span');
      position.className = 'ranking-position';
      position.textContent = String(index + 1);

      const textWrap = document.createElement('div');

      const label = document.createElement('div');
      label.className = 'fw-semibold';
      label.textContent = item.label == null ? '' : String(item.label);

      const attempts = document.createElement('div');
      attempts.className = 'small text-muted';
      attempts.textContent = `${Number(item.attempts) || 0} percobaan`;

      textWrap.append(label, attempts);
      left.append(position, textWrap);

      const score = document.createElement('div');
      score.className = 'ranking-score';
      score.textContent = `${Number(item.averageScore) || 0}%`;

      row.append(left, score);
      rankingPanel.appendChild(row);
    });
  };

  const fetchRanking = async () => {
    if (!rankingPanel) {
      return;
    }

    try {
      const response = await fetch(rankingPanel.dataset.endpoint, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Failed to load ranking');
      }

      const payload = await response.json();
      renderRanking(payload.ranking || []);

      if (rankingStatus && payload.updatedAt) {
        rankingStatus.textContent = `Pembaruan terakhir: ${new Date(payload.updatedAt).toLocaleTimeString('id-ID')}`;
      }
    } catch (error) {
      if (rankingStatus) {
        rankingStatus.textContent = 'Ranking live sedang tidak tersedia.';
      }
    }
  };

  if (rankingPanel) {
    fetchRanking();
    window.setInterval(fetchRanking, 3000);
  }

  // Progress ring animation for result page
  const ringWrap = document.querySelector('[data-ring]');
  if (ringWrap) {
    const bar = ringWrap.querySelector('[data-ring-bar]');
    const valueEl = ringWrap.querySelector('[data-ring-value]');
    const target = Number(ringWrap.dataset.value || 0);
    const size = Number(ringWrap.dataset.size || 128);
    const r = 54;
    const circumference = 2 * Math.PI * r;

    if (bar) {
      bar.style.strokeDasharray = circumference;
      bar.style.strokeDashoffset = circumference;
    }

    const animateRing = (ts) => {
      let start = null;
      const step = (time) => {
        if (!start) start = time;
        const progress = Math.min((time - start) / 1200, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(eased * target);
        if (valueEl) valueEl.textContent = current + '%';
        if (bar) bar.style.strokeDashoffset = circumference * (1 - (eased * target) / 100);
        if (progress < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    // Trigger once visible
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animateRing();
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.4 });
      io.observe(ringWrap);
    } else {
      animateRing();
    }

    // Pixel (square) confetti celebration for good scores
    const PIXEL_COLORS = ['#7c3aed', '#ec4899', '#22d3ee', '#fbbf24', '#34d399'];
    const fireConfetti = () => {
      if (typeof confetti === 'undefined' || target < 60) return;
      const duration = 2500;
      const end = Date.now() + duration;
      const burst = (x) => {
        confetti({
          particleCount: 6,
          angle: x === 0 ? 60 : 120,
          spread: 60,
          startVelocity: 42,
          gravity: 0.7,
          scalar: 1.1,
          ticks: 180,
          shapes: ['square'],
          colors: PIXEL_COLORS,
          origin: { x, y: 0.7 },
          disableForReducedMotion: true
        });
      };
      (function frame() {
        burst(0);
        burst(1);
        if (Date.now() < end) requestAnimationFrame(frame);
      })();
    };
    fireConfetti();
  }

  answerCards.forEach((card) => {
    card.addEventListener('click', () => {
      if (answerInput) {
        answerInput.value = card.dataset.answer || '';
      }

      answerCards.forEach((item) => item.classList.remove('is-active'));
      card.classList.add('is-active');

      // Enable the submit button once an answer is selected
      if (submitBtn) {
        submitBtn.disabled = false;
      }
    });
  });
});
