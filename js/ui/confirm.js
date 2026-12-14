let activeResolve = null;

/**
 * Checks whether the multi-OBS confirmation modal is currently visible.
 */
export function isConfirmModalOpen() {
  const modal = document.getElementById('obsConfirmModal');
  return Boolean(modal && !modal.classList.contains('hidden'));
}

/**
 * Prompts the user before triggering an OBS spin when more than one OBS overlay
 * (?obs=1) instance is connected, explaining why it is asking.
 *
 * Returns a Promise<boolean>: true to proceed, false to cancel.
 */
export function confirmMultiObsSpin(overlayCount, { noRepeats = true } = {}) {
  if (overlayCount <= 1) return Promise.resolve(true);

  const modal = document.getElementById('obsConfirmModal');
  const leadEl = document.getElementById('obsConfirmLead');
  const reasonEl = document.getElementById('obsConfirmReason');
  const cancelBtn = document.getElementById('obsConfirmCancelBtn');
  const proceedBtn = document.getElementById('obsConfirmProceedBtn');

  const leadText = `Are you sure you want to spin? ${overlayCount} OBS overlay instances are currently open.`;
  const reasonText = noRepeats
    ? `Reason: Triggering a spin sends it to all ${overlayCount} open overlays at once — each instance will roll a separate Pokémon and remove it from your pool (${overlayCount} removed instead of 1). Close any extra overlay tabs or OBS Browser Sources first to avoid duplicate rolls.`
    : `Reason: Triggering a spin sends it to all ${overlayCount} open overlays at once — each instance will roll a different Pokémon independently. Close any extra overlay tabs or OBS Browser Sources first if you only want one spin.`;

  if (!modal || !leadEl || !reasonEl || !cancelBtn || !proceedBtn) {
    return Promise.resolve(window.confirm(`${leadText}\n\n${reasonText}`));
  }

  if (activeResolve) {
    activeResolve(false);
    activeResolve = null;
  }

  const previousFocus = document.activeElement;
  leadEl.textContent = leadText;
  reasonEl.textContent = reasonText;
  modal.classList.remove('hidden');

  return new Promise((resolve) => {
    const finish = (confirmed) => {
      modal.classList.add('hidden');
      cancelBtn.removeEventListener('click', onCancel);
      proceedBtn.removeEventListener('click', onProceed);
      modal.removeEventListener('click', onBackdropClick);
      window.removeEventListener('keydown', onKeyDown, true);
      if (activeResolve === finish) activeResolve = null;
      if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
      resolve(confirmed);
    };

    const onCancel = () => finish(false);
    const onProceed = () => finish(true);
    const onBackdropClick = (e) => {
      if (e.target === modal) finish(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const next = document.activeElement === cancelBtn ? proceedBtn : cancelBtn;
        next.focus();
      }
    };

    activeResolve = finish;
    cancelBtn.addEventListener('click', onCancel);
    proceedBtn.addEventListener('click', onProceed);
    modal.addEventListener('click', onBackdropClick);
    window.addEventListener('keydown', onKeyDown, true);
    cancelBtn.focus();
  });
}
