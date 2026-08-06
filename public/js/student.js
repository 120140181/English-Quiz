document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('[data-quiz-form]');
  const answerInput = document.querySelector('[data-selected-answer]');
  const countdown = document.querySelector('[data-countdown]');
  const progressFill = document.querySelector('[data-progress-fill]');
  const answerCards = document.querySelectorAll('[data-answer]');
  const rankingPanel = document.querySelector('[data-live-ranking]');
  const rankingStatus = document.querySelector('[data-ranking-status]');

  if (progressFill) {
    progressFill.style.transition = 'width 0.5s ease';
  }

  if (form && countdown) {
    let secondsLeft = Number(countdown.dataset.seconds || 15);
    const timerLabel = countdown.querySelector('.timer-value') || countdown;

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
        if (answerInput && !answerInput.value) {
          answerInput.value = '';
        }
        form.requestSubmit ? form.requestSubmit() : form.submit();
      }
    }, 1000);
  }

  const renderRanking = (ranking) => {
    if (!rankingPanel) {
      return;
    }

    rankingPanel.innerHTML = '';

    if (!ranking.length) {
      rankingPanel.innerHTML = '<div class="text-muted">Belum ada ranking.</div>';
      return;
    }

    ranking.slice(0, 10).forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'ranking-item';
      row.innerHTML = `
        <div class="ranking-left">
          <span class="ranking-position">${index + 1}</span>
          <div>
            <div class="fw-semibold">${item.label}</div>
            <div class="small text-muted">${item.attempts} percobaan</div>
          </div>
        </div>
        <div class="ranking-score">${item.averageScore}%</div>
      `;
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

  answerCards.forEach((card) => {
    card.addEventListener('click', () => {
      if (answerInput) {
        answerInput.value = card.dataset.answer || '';
      }

      answerCards.forEach((item) => item.classList.remove('is-active'));
      card.classList.add('is-active');

      if (form) {
        form.requestSubmit ? form.requestSubmit() : form.submit();
      }
    });
  });
});
