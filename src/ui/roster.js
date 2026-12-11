// Renders and manages the duck roster: searching and filtering by duck name,
// description, or creator; showing sprite cards and stats; and coordinating
// player selections, availability, and hover details in the selection UI.
export function createRosterUI({
  runtime,
  querySelector,
  querySelectorAll,
  getCurrentPlayer,
  getDuckGraphic,
  accessories,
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
    querySelector('#rosterCount').textContent = `${visibleDucks.length} / ${availableCount}`;
    if (!visibleDucks.length) {
      roster.innerHTML = '<div class="loading">No ducks match that search.</div>';
      return;
    }

    roster.innerHTML = `<div class="duck-grid">${visibleDucks.map(renderDuckCard).join('')}</div>`;
    for (const card of querySelectorAll('.duck-card')) {
      const duck = runtime.ducks.find((candidate) => candidate.id === card.dataset.duck);
      card.addEventListener('mouseenter', () => renderDuckDetails(duck));
      card.addEventListener('focus', () => renderDuckDetails(duck));
      card.addEventListener('click', () => selectDuckForPlayer(duck));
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
    const accessoryClass = owners[0]?.hatId ? 'has-accessory' : '';
    return `<button type="button" class="duck-card ${isSelected ? 'selected ' : ''}${unavailableClass} ${accessoryClass}" style="--card-accent:${ownerColor}" data-duck="${escapeHtml(duck.id)}" ${disabledAttribute} aria-label="${escapeHtml(duck.name)}${isLockedTestDuck ? ' code locked' : duck.selectable ? '' : ' unavailable'}">${selectedRibbon}${unavailableLabel}<span class="duck-art">${getDuckGraphic(duck, owners[0]?.hatId || '')}</span><span class="duck-name">${escapeHtml(duck.name)}</span></button>`;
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
    const hatTargetDuck = runtime.ducks.find((candidate) => candidate.id === currentPlayer?.duckId) || duck;
    const equippedHatId = currentPlayer?.duckId ? currentPlayer.hatId || '' : '';
    const selectedAccessory = accessories.find((accessory) => accessory.id === equippedHatId);
    const canEquipHat = currentPlayer?.duckId === hatTargetDuck.id;
    const hatChoices = accessories.filter((accessory) => (
      runtime.hatAccessUnlocked || hatTargetDuck.ownedHats.includes(accessory.id)
    ));
    const hatControls = hatChoices.length ? `<div class="hat-choices"><span>HATS${currentPlayer?.duckId ? ` · ${escapeHtml(hatTargetDuck.name)}` : ''}</span>${hatChoices.map((accessory) => `<button type="button" data-hat="${accessory.id}" class="hat-choice ${equippedHatId === accessory.id ? 'selected' : ''}" aria-label="Equip ${escapeHtml(accessory.name)}" title="Equip ${escapeHtml(accessory.name)}" ${canEquipHat ? '' : 'disabled'}><img class="${accessory.flipX ? 'flipped' : ''}" src="${accessory.hat}" alt=""></button>`).join('')}${equippedHatId ? '<button type="button" data-hat="" class="hat-unequip" aria-label="Unequip hat" title="Unequip hat" ' + (canEquipHat ? '' : 'disabled') + '>Unequip</button>' : ''}</div>` : '';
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
      ${selectedAccessory ? `<div class="detail-creator">${escapeHtml(hatTargetDuck.name)} has the ${escapeHtml(selectedAccessory.name)} moveset equipped</div>` : ''}
      ${hatControls}
      <div class="stats">${renderStatRow(duck, 'Strength', 'strength')}${renderStatRow(duck, 'Health', 'health')}${renderStatRow(duck, 'Focus', 'focus')}</div>
      ${missingData}`;
    for (const button of querySelectorAll('#detailsPanel [data-hat]')) {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        selectHatForPlayer(hatTargetDuck, button.dataset.hat);
      });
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
