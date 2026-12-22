// Renders and manages the duck roster: searching and filtering by duck name,
// description, or creator; showing sprite cards and stats; and coordinating
// player selections, availability, and hover details in the selection UI.
export function createRosterUI({
  runtime,
  querySelector,
  querySelectorAll,
  getCurrentPlayer,
  getDuckGraphic,
  escapeHtml,
  selectDuckForPlayer,
  selectHatForPlayer,
}) {
  function getPlayersSelectingDuck(duckId) {
    return runtime.players.filter((player) => player.duckId === duckId);
  }

  function getFilteredDucks() {
    const query = runtime.state.query.trim().toLowerCase();
    const availableDucks = runtime.ducks;
    if (!query) return availableDucks;

    const matches = availableDucks.filter((duck) => {
      const searchableText = [duck.name, duck.description, duck.creator].join(' ').toLowerCase();
      return searchableText.includes(query);
    });
    const visibleDucks = new Map(matches.map((duck) => [duck.id, duck]));
    for (const player of runtime.players) {
      if (!player.duckId) continue;
      const selectedDuck = runtime.ducks.find((duck) => duck.id === player.duckId);
      if (selectedDuck) visibleDucks.set(selectedDuck.id, selectedDuck);
    }
    return [...visibleDucks.values()];
  }

  function renderRoster() {
    const roster = querySelector('#rosterScroll');
    if (!runtime.ducks.length) {
      if (runtime.state.apiStatus !== 'error') roster.innerHTML = '<div class="loading">No ducks found.</div>';
      querySelector('#rosterCount').textContent = '0 ducks';
      return;
    }

    const visibleDucks = getFilteredDucks();
    const availableCount = runtime.ducks.length;
    const ducksWithSkins = runtime.ducks.filter((duck) => duck.availableSkins.length).length;
    querySelector('#rosterCount').textContent = `${visibleDucks.length} / ${availableCount} · ${ducksWithSkins} with skins`;
    if (!visibleDucks.length) {
      roster.innerHTML = '<div class="loading">No ducks match that search.</div>';
      return;
    }

    roster.innerHTML = `<div class="duck-grid">${visibleDucks.map(renderDuckCard).join('')}</div>`;
    bindSkinImageFallbacks();
    for (const card of querySelectorAll('.duck-card')) {
      const duck = runtime.ducks.find((candidate) => candidate.id === card.dataset.duck);
      card.addEventListener('mouseenter', () => renderDuckDetails(duck));
      card.addEventListener('focus', () => renderDuckDetails(duck));
      card.addEventListener('click', () => selectDuckForPlayer(duck));
    }
    for (const button of querySelectorAll('[data-card-skin]')) {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        const duck = runtime.ducks.find((candidate) => candidate.id === button.dataset.duck);
        selectHatForPlayer(duck, button.dataset.cardSkin);
      });
    }
  }

  function renderDuckCard(duck) {
    const owners = getPlayersSelectingDuck(duck.id);
    const isMine = owners.some((player) => player.id === runtime.myPlayerId);
    const isSelected = owners.length > 0;
    const ownerLabel = owners.map((player) => `P${player.slot}`).join(' + ');
    const selectedRibbon = isSelected
      ? `<span class="selected-ribbon">${isMine ? 'YOU ? ' : ''}${ownerLabel}</span>`
      : '';
    const isLockedTestDuck = duck.testOnly && !runtime.testDuckAccessUnlocked;
    const canSelectDuck = duck.selectable && !isLockedTestDuck;
    const unavailableLabel = canSelectDuck ? '' : `<span class="unavailable-tag">${isLockedTestDuck ? 'Code locked' : 'Unavailable'}</span>`;
    const unavailableClass = canSelectDuck ? '' : 'unavailable';
    const disabledAttribute = canSelectDuck ? '' : 'disabled';
    const ownerColor = owners[0]?.color || '#e8bd55';
    const localOwner = owners.find((player) => player.id === runtime.myPlayerId);
    const selectedHatId = localOwner?.hatId || owners.find((player) => player.hatId)?.hatId || '';
    const canEquipSkin = localOwner?.duckId === duck.id && !runtime.game.active;
    const skinControls = duck.availableSkins.length
      ? `<div class="hat-choices card-hat-choices" aria-label="Owned skins for ${escapeHtml(duck.name)}">${duck.availableSkins.map((skin) => `<button type="button" data-card-skin="${escapeHtml(skin.id)}" data-duck="${escapeHtml(duck.id)}" class="hat-choice ${selectedHatId === skin.id ? 'selected' : ''}" aria-label="Equip ${escapeHtml(skin.name)} on ${escapeHtml(duck.name)}" title="${escapeHtml(skin.name)}" ${canEquipSkin ? '' : 'disabled'}>${skin.image ? `<img src="${escapeHtml(skin.image)}" alt="">` : `<span>${escapeHtml(skin.name)}</span>`}</button>`).join('')}${selectedHatId ? `<button type="button" data-card-skin="" data-duck="${escapeHtml(duck.id)}" class="hat-unequip card-hat-unequip" aria-label="Unequip skin from ${escapeHtml(duck.name)}" title="Unequip skin" ${canEquipSkin ? '' : 'disabled'}>×</button>` : ''}</div>`
      : '<div class="duck-skins-empty">No owned skins</div>';
    return `<div class="duck-card-shell"><button type="button" class="duck-card ${isSelected ? 'selected ' : ''}${unavailableClass}" style="--card-accent:${ownerColor}" data-duck="${escapeHtml(duck.id)}" ${disabledAttribute} aria-label="${escapeHtml(duck.name)}${isLockedTestDuck ? ' code locked' : duck.selectable ? '' : ' unavailable'}">${selectedRibbon}${unavailableLabel}<span class="duck-art">${getDuckGraphic(duck, selectedHatId)}</span><span class="duck-name">${escapeHtml(duck.name)}</span></button>${skinControls}</div>`;
  }

  function renderDuckDetails(duck) {
    if (!duck) return;
    runtime.hoverDuck = duck;
    const owners = getPlayersSelectingDuck(duck.id).map((player) => `P${player.slot}`).join(', ');
    const isLockedTestDuck = duck.testOnly && !runtime.testDuckAccessUnlocked;
    const profileLabel = isLockedTestDuck ? 'Test duck · code locked' : duck.selectable ? 'Fighter profile' : 'Unavailable fighter';
    const statusLabel = isLockedTestDuck ? 'LOCKED' : owners ? `PICKED ${owners}` : duck.derpy ? 'DERPY' : 'READY';
    const currentPlayer = getCurrentPlayer();
    const selectedHatId = currentPlayer?.duckId === duck.id ? currentPlayer.hatId || '' : '';

    const canEquipHat = currentPlayer?.duckId === duck.id;
    const selectedSkin = duck.availableSkins.find((skin) => skin.id === selectedHatId);
    const hatChoices = duck.availableSkins;
    const hatControls = hatChoices.length ? `<div class="hat-choices"><span>SKINS</span>${hatChoices.map((skin) => `<button type="button" data-hat="${escapeHtml(skin.id)}" class="hat-choice ${selectedHatId === skin.id ? 'selected' : ''}" aria-label="Equip ${escapeHtml(skin.name)}" title="${escapeHtml(skin.name)}" ${canEquipHat ? '' : 'disabled'}>${skin.image ? `<img src="${escapeHtml(skin.image)}" alt="">` : `<span>${escapeHtml(skin.name)}</span>`}</button>`).join('')}${selectedHatId ? '<button type="button" data-hat="" class="hat-unequip" aria-label="Unequip skin" title="Unequip skin" ' + (canEquipHat ? '' : 'disabled') + '>Unequip</button>' : ''}</div>` : '';

    const missingData = duck.selectable
      ? ''
      : `<div class="detail-bio" style="color:#ff9389;margin-top:9px">Missing required ${escapeHtml(duck.missing.join(' and '))} data.</div>`;
    querySelector('#detailsPanel').innerHTML = `
      <div class="details-top"><span class="details-kicker">${profileLabel}</span><span class="step-tag" style="font-size:8px">${statusLabel}</span></div>
      <div class="detail-art ${selectedHatId ? 'has-hat' : ''}">${getDuckGraphic(duck, selectedHatId)}</div>
      <h3 class="detail-name">${escapeHtml(duck.name)}</h3>
      <div class="detail-creator">Built by ${escapeHtml(duck.creator)}</div>
      <p class="detail-bio">${escapeHtml(duck.description || 'No description provided.')}</p>
      <div class="detail-creator">Light · Heavy · Charged attack</div>

      ${selectedSkin ? `<div class="detail-creator">${escapeHtml(selectedSkin.name)} equipped</div>` : ''}

      ${hatControls}
      <div class="stats">${renderStatRow(duck, 'Strength', 'strength')}${renderStatRow(duck, 'Health', 'health')}${renderStatRow(duck, 'Focus', 'focus')}</div>
      ${missingData}`;
    for (const button of querySelectorAll('#detailsPanel [data-hat]')) {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        selectHatForPlayer(hatTargetDuck, button.dataset.hat);
      });
    }
    bindSkinImageFallbacks();
  }

  function bindSkinImageFallbacks() {
    for (const image of querySelectorAll('.hat-choice img')) {
      image.addEventListener('error', () => {
        const fallback = document.createElement('span');
        fallback.textContent = image.closest('button')?.title || 'Skin';
        image.replaceWith(fallback);
      }, { once: true });
    }
  }

  function renderStatRow(duck, label, statName) {
    const statValue = Number(duck.stats[statName]);
    const displayedValue = Number.isFinite(statValue) ? Math.max(0, Math.min(100, statValue)) : 0;
    const normalizedValue = displayedValue;
    const width = Math.max(5, normalizedValue * 10);
    const descriptions = {
      strength: 'Each Strength point adds 0.38 damage to normal melee/blaster hits and 0.65 to specials/other projectiles. Final Smash adds 0.8 per point, up to +24.',
      health: 'Reduces normal hit damage by 3% per point, up to 42%. Final Smash damage reduction is 2% per point, up to 35%.',
      focus: 'Focus increases shield regeneration speed, up to twice the base rate.',
    };
    const description = descriptions[statName] || '';
    const meterClass = statName === 'health' || statName === 'focus' ? `meter-${statName}` : '';
    return `<div class="stat-row"><div class="stat-label"><span title="${escapeHtml(description)}">${label} <i class="stat-info" title="${escapeHtml(description)}" aria-label="${escapeHtml(description)}">ⓘ</i></span><b>${escapeHtml(displayedValue)}</b></div><div class="meter ${meterClass}"><i style="width:${width}%"></i></div></div>`;
  }

  function renderPlayers() {
    const slots = Array.from({ length: 4 }, (_, index) => (
      runtime.players.find((player) => player.slot === index + 1)
    ));
    querySelector('#playerStrip').innerHTML = slots.map(renderPlayerSlot).join('');
    const currentPlayer = getCurrentPlayer();
    const selectedDuck = runtime.ducks.find((duck) => duck.id === currentPlayer?.duckId);
    querySelector('#selectionHint').textContent = currentPlayer?.duckId
      ? `Your fighter: ${selectedDuck?.name || 'selected'} ? click a different duck to switch`
      : 'Select a ready duck to mark your fighter.';
    const readyButton = querySelector('#readyButton');
    readyButton.hidden = !!runtime.practiceMode;
    readyButton.disabled = !currentPlayer?.duckId || runtime.game.active;
    readyButton.classList.toggle('is-ready', !!currentPlayer?.ready);
    readyButton.textContent = currentPlayer?.ready ? 'Not ready' : 'Ready up';
    const trainingButton = querySelector('#startTrainingButton');
    trainingButton.hidden = !runtime.practiceMode;
    trainingButton.disabled = !currentPlayer?.duckId || runtime.game.active;
  }

  function renderPlayerSlot(player, index) {
    const slotNumber = index + 1;
    if (!player) {
      return `<div class="player-slot empty" data-number="${slotNumber}" style="--pcolor:#495661"><span class="ps-name">Waiting for player</span><span class="ps-duck">Share the room code to invite</span></div>`;
    }
    const name = `${escapeHtml(player.name)}${player.id === runtime.myPlayerId ? ' (YOU)' : ''}`;
    const offline = player.online === false;
    const status = `${offline ? ' ? RECONNECTING' : ''}${player.ready ? '<span class="ps-ready">READY</span>' : ''}`;
    const selectedDuck = runtime.ducks.find((duck) => duck.id === player.duckId);
    if (selectedDuck) getDuckGraphic(selectedDuck, player.hatId || '');
    const duckName = player.duckId ? escapeHtml(selectedDuck?.name || 'Selected duck') : 'Choose a duck?';
    const kickButton = runtime.isHost && player.id !== runtime.myPlayerId
      ? `<button type="button" class="kick-player" data-kick-player="${escapeHtml(player.id)}" aria-label="Kick ${escapeHtml(player.name)}">Kick</button>`
      : '';
    return `<div class="player-slot ${player.id === runtime.myPlayerId ? 'me ' : ''}${offline ? 'offline' : ''}" data-number="${slotNumber}" style="--pcolor:${player.color}">${kickButton}<span class="ps-name">${name}${status}</span><span class="ps-duck">${duckName}</span></div>`;
  }

  return { renderRoster, renderDuckDetails, renderPlayers };
}
