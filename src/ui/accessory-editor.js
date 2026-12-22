// Lets local developers tune accessory anchors against a live duck preview.
const ACCESSORY_SETTING_KEYS = [
  'hatAnchorX', 'hatAnchorY', 'hatScale', 'flipX',
  'weaponPivotX', 'weaponPivotY', 'weaponOffsetX', 'weaponOffsetY',
  'weaponScale', 'weaponSwingAngle', 'weaponFlipX',
];

export function createAccessoryEditor({
  accessories,
  getDucks,
  getDuckGraphic,
  spriteCache,
  getSpriteKey,
  accessoryImages,
  getVisibleBounds,
  invalidateAccessorySprites,
  querySelector,
  escapeHtml,
  saveSettings,
  onChange,
}) {
  const modal = querySelector('#accessoryEditor');
  const canvas = querySelector('#accessoryPreview');
  const context = canvas.getContext('2d');
  const accessorySelect = querySelector('#accessorySelect');
  const defaultSettings = new Map();
  const previewImage = new Image();
  let previewImageSource = '';
  let selectedAccessory = accessories[0];
  let animationFrame = 0;
  let previewDuck = null;
  let previewLayout = null;
  let draggingSetting = '';

  function open() {
    modal.hidden = false;
    refreshAccessoryOptions();
    if (!accessories.length) {
      querySelector('#accessoryEditorStatus').textContent = 'No duck skins are available to edit.';
      return;
    }
    selectedAccessory = accessories.find((accessory) => accessory.id === accessorySelect.value) || accessories[0];
    renderSettings();
    invalidateAccessorySprites();
    renderPreview();
    animationFrame = requestAnimationFrame(animatePreview);
    querySelector('#closeAccessoryEditor').focus();
  }

  function refreshAccessoryOptions() {
    accessorySelect.innerHTML = accessories.map((accessory) => (
      `<option value="${escapeHtml(accessory.id)}">${escapeHtml(accessory.name)}</option>`
    )).join('');
    for (const accessory of accessories) {
      if (!defaultSettings.has(accessory.id)) {
        defaultSettings.set(accessory.id, { ...accessory, ...accessory.defaultSettings });
      }
    }
    querySelector('#copySharedFit').disabled = !accessories.length;
  }

  function close() {
    modal.hidden = true;
    cancelAnimationFrame(animationFrame);
  }

  function animatePreview() {
    if (modal.hidden) return;
    renderPreview();
    animationFrame = requestAnimationFrame(animatePreview);
  }

  function renderSettings() {
    for (const input of modal.querySelectorAll('[data-setting]')) {
      const value = selectedAccessory[input.dataset.setting];
      input.value = value;
      updateSettingOutput(input);
    }
    querySelector('#hatFlipSetting').checked = !!selectedAccessory.flipX;
    querySelector('#weaponFlipSetting').checked = !!selectedAccessory.weaponFlipX;
  }

  function updateSettingOutput(input) {
    const output = modal.querySelector(`[data-output="${input.dataset.setting}"]`);
    if (output) output.value = Number(input.value).toFixed(input.step < 1 ? 2 : 0);
  }

  function getPreviewDuck() {
    const ducks = getDucks();
    return ducks.find((duck) => duck.selectable) || ducks[0] || null;
  }

  function drawPreviewDuck() {
    previewDuck = getPreviewDuck();
    if (!previewDuck) return;
    getDuckGraphic(previewDuck, selectedAccessory.id);
    const imageSource = spriteCache.get(getSpriteKey(previewDuck.id, selectedAccessory.id));
    if (!imageSource) return;
    if (previewImageSource !== imageSource) {
      previewImageSource = imageSource;
      previewImage.onload = () => {
        if (!modal.hidden) renderPreview();
      };
      previewImage.src = imageSource;
      return;
    }
    if (!previewImage.complete) return;
    const previewScale = 1.7;
    const fighterX = canvas.width / 2;
    const fighterY = 220;
    const hatScale = (224 + 92) / 224;
    const imageHeight = 86 * hatScale;
    const topOffset = 92 * imageHeight / (224 + 92);
    const imageX = fighterX - 57.5 * previewScale;
    const imageY = fighterY - 47 * previewScale - topOffset * previewScale;
    const imageWidth = 92 * (300 / 240) * previewScale;
    const displayedImageHeight = imageHeight * previewScale;
    context.drawImage(
      previewImage,
      imageX,
      imageY,
      imageWidth,
      displayedImageHeight,
    );
    const hatAnchorX = imageX + (15 + selectedAccessory.hatAnchorX) * 2 * imageWidth / 300;
    const hatAnchorY = imageY + (46 + selectedAccessory.hatAnchorY) * 2 * displayedImageHeight / 316;
    previewLayout = { fighterX, fighterY, previewScale, imageX, imageY, imageWidth, displayedImageHeight };
    previewLayout.hatAnchor = { x: hatAnchorX, y: hatAnchorY };
    drawAnchorMarker(hatAnchorX, hatAnchorY, '#71d2ff');
    drawWeaponPreview(fighterX, fighterY, previewScale);
  }

  function drawWeaponPreview(fighterX, fighterY, previewScale) {
    const weapon = accessoryImages.get(`weapon:${selectedAccessory.id}`);
    if (!weapon?.complete) return;
    const bounds = getVisibleBounds(weapon, `weapon:${selectedAccessory.id}`);
    const weaponScale = Math.min(108 / bounds.width, 138 / bounds.height)
      * selectedAccessory.weaponScale * previewScale;
    const width = bounds.width * weaponScale;
    const height = bounds.height * weaponScale;
    const pivotX = selectedAccessory.weaponPivotX * previewScale;
    const pivotY = selectedAccessory.weaponPivotY * previewScale;
    const offsetX = (selectedAccessory.weaponOffsetX - selectedAccessory.weaponPivotX) * previewScale;
    const offsetY = (selectedAccessory.weaponOffsetY - selectedAccessory.weaponPivotY) * previewScale;
    const swing = Math.sin(performance.now() / 240) * selectedAccessory.weaponSwingAngle * 0.5;

    context.save();
    context.translate(fighterX + pivotX, fighterY + pivotY);
    context.rotate(swing);
    context.translate(offsetX, offsetY);
    if (selectedAccessory.weaponFlipX) context.scale(-1, 1);
    context.shadowColor = '#ffe17b';
    context.shadowBlur = 13;
    context.drawImage(
      weapon,
      bounds.left,
      bounds.top,
      bounds.width,
      bounds.height,
      -width / 2,
      -height / 2,
      width,
      height,
    );
    context.restore();
    drawAnchorMarker(fighterX + pivotX, fighterY + pivotY, '#ff7171');
    const centerOffsetX = offsetX * Math.cos(swing) - offsetY * Math.sin(swing);
    const centerOffsetY = offsetX * Math.sin(swing) + offsetY * Math.cos(swing);
    previewLayout.weaponSwing = swing;
    previewLayout.weaponPivot = { x: fighterX + pivotX, y: fighterY + pivotY };
    previewLayout.weaponOffset = { x: fighterX + pivotX + centerOffsetX, y: fighterY + pivotY + centerOffsetY };
    drawAnchorMarker(previewLayout.weaponPivot.x, previewLayout.weaponPivot.y, '#ff7171');
    drawAnchorMarker(previewLayout.weaponOffset.x, previewLayout.weaponOffset.y, '#ffdc71');
  }

  function drawAnchorMarker(x, y, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, 4, 0, Math.PI * 2);
    context.fill();
  }

  function renderPreview() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    const background = context.createLinearGradient(0, 0, 0, canvas.height);
    background.addColorStop(0, '#1c3345');
    background.addColorStop(1, '#111a23');
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#ffffff18';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(canvas.width / 2, 0);
    context.lineTo(canvas.width / 2, canvas.height);
    context.moveTo(0, 220);
    context.lineTo(canvas.width, 220);
    context.stroke();
    context.fillStyle = '#f0c257';
    context.font = '700 12px system-ui';
    context.textAlign = 'left';
    context.fillText(previewDuck?.name || 'Sample duck', 14, 22);
    drawPreviewDuck();
  }

  function applySettings() {
    invalidateAccessorySprites();
    const saved = saveSettings();
    onChange();
    querySelector('#accessoryEditorStatus').textContent = saved
      ? 'Saved on this device.'
      : 'Changes apply now, but this browser could not save them.';
    renderPreview();
  }

  function setRangeSetting(setting, value) {
    setRangeSettings([[setting, value]]);
  }

  function setRangeSettings(settings) {
    for (const [setting, value] of settings) {
      const input = modal.querySelector(`[data-setting="${setting}"]`);
      const minimum = Number(input.min);
      const maximum = Number(input.max);
      const step = Number(input.step);
      const boundedValue = Math.max(minimum, Math.min(maximum, value));
      const steppedValue = minimum + Math.round((boundedValue - minimum) / step) * step;
      selectedAccessory[setting] = Number(steppedValue.toFixed(step < 1 ? 2 : 0));
      input.value = selectedAccessory[setting];
      updateSettingOutput(input);
    }
    applySettings();
  }

  function getCanvasPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height,
    };
  }

  function handlePreviewPointerDown(event) {
    if (!previewLayout) return;
    const point = getCanvasPoint(event);
    const markers = [
      ['hatAnchor', previewLayout.hatAnchor],
      ['weaponPivot', previewLayout.weaponPivot],
      ['weaponOffset', previewLayout.weaponOffset],
    ];
    const nearestMarker = markers.find(([, marker]) => marker && Math.hypot(point.x - marker.x, point.y - marker.y) < 16);
    if (!nearestMarker) return;
    draggingSetting = nearestMarker[0];
    canvas.setPointerCapture(event.pointerId);
  }

  function handlePreviewPointerMove(event) {
    if (!draggingSetting || !previewLayout) return;
    const point = getCanvasPoint(event);
    if (draggingSetting === 'hatAnchor') {
      const hatAnchorX = (point.x - previewLayout.imageX) * 300 / (2 * previewLayout.imageWidth) - 15;
      const hatAnchorY = (point.y - previewLayout.imageY) * 316 / (2 * previewLayout.displayedImageHeight) - 46;
      setRangeSettings([['hatAnchorX', hatAnchorX], ['hatAnchorY', hatAnchorY]]);
      return;
    }
    if (draggingSetting === 'weaponPivot') {
      const pivotX = (point.x - previewLayout.fighterX) / previewLayout.previewScale;
      const pivotY = (point.y - previewLayout.fighterY) / previewLayout.previewScale;
      setRangeSettings([['weaponPivotX', pivotX], ['weaponPivotY', pivotY]]);
      return;
    }
    const relativeX = (point.x - previewLayout.fighterX) / previewLayout.previewScale - selectedAccessory.weaponPivotX;
    const relativeY = (point.y - previewLayout.fighterY) / previewLayout.previewScale - selectedAccessory.weaponPivotY;
    const swing = previewLayout.weaponSwing;
    const offsetX = selectedAccessory.weaponPivotX + relativeX * Math.cos(swing) + relativeY * Math.sin(swing);
    const offsetY = selectedAccessory.weaponPivotY - relativeX * Math.sin(swing) + relativeY * Math.cos(swing);
    setRangeSettings([['weaponOffsetX', offsetX], ['weaponOffsetY', offsetY]]);
  }

  function handlePreviewPointerUp() {
    draggingSetting = '';
  }

  function exportSettings() {
    const settings = Object.fromEntries(accessories.map((accessory) => [
      accessory.id,
      Object.fromEntries(ACCESSORY_SETTING_KEYS.map((key) => [key, accessory[key]])),
    ]));
    const fileContents = JSON.stringify({ schemaVersion: 1, settings }, null, 2);
    const file = new Blob([fileContents], { type: 'application/json' });
    const fileUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = fileUrl;
    link.download = 'duckdev-accessory-settings.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1_000);
    querySelector('#accessoryEditorStatus').textContent = 'Exported a shareable settings file.';
  }

  async function importSettings(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const importedData = JSON.parse(await file.text());
      if (importedData.schemaVersion !== 1 || !isSettingsRecord(importedData.settings)) {
        throw new Error('This is not a supported DUCKDEV settings file.');
      }
      applyImportedSettings(importedData.settings);
      renderSettings();
      applySettings();
      querySelector('#accessoryEditorStatus').textContent = 'Imported and saved settings for this device.';
    } catch (error) {
      querySelector('#accessoryEditorStatus').textContent = error.message || 'Could not read that settings file.';
    } finally {
      event.target.value = '';
    }
  }

  async function copySharedFit() {
    if (!selectedAccessory) return;
    const skinKey = selectedAccessory.slug || selectedAccessory.id;
    const settings = Object.fromEntries(ACCESSORY_SETTING_KEYS.map((key) => [key, selectedAccessory[key]]));
    const snippet = `${JSON.stringify(skinKey)}: ${JSON.stringify(settings, null, 2)},`;
    const output = querySelector('#sharedFitOutput');
    output.value = snippet;
    output.hidden = false;
    output.focus();
    output.select();
    try {
      await navigator.clipboard.writeText(snippet);
      querySelector('#accessoryEditorStatus').textContent = 'Copied. Paste this snippet here and I can make this skin fit the same for everyone.';
    } catch {
      querySelector('#accessoryEditorStatus').textContent = 'Snippet selected below. Copy it and paste it here to make this skin fit the same for everyone.';
    }
  }

  function isSettingsRecord(value) {
    return value && typeof value === 'object' && !Array.isArray(value);
  }

  function applyImportedSettings(settings) {
    let importedValues = 0;
    for (const accessory of accessories) {
      const accessorySettings = settings[accessory.id];
      if (!isSettingsRecord(accessorySettings)) continue;
      for (const key of ACCESSORY_SETTING_KEYS) {
        if (!Object.hasOwn(accessorySettings, key)) continue;
        const value = accessorySettings[key];
        if (typeof value !== typeof accessory[key]
          || (typeof value === 'number' && !Number.isFinite(value))) continue;
        accessory[key] = value;
        importedValues += 1;
      }
    }
    if (!importedValues) throw new Error('No accessory settings were found in that file.');
  }

  function bindEvents() {
    accessorySelect.addEventListener('change', () => {
      selectedAccessory = accessories.find((accessory) => accessory.id === accessorySelect.value) || accessories[0];
      renderSettings();
      invalidateAccessorySprites();
      onChange();
      renderPreview();
    });
    for (const input of modal.querySelectorAll('[data-setting]')) {
      input.addEventListener('input', () => {
        setRangeSetting(input.dataset.setting, Number(input.value));
      });
    }
    canvas.addEventListener('pointerdown', handlePreviewPointerDown);
    canvas.addEventListener('pointermove', handlePreviewPointerMove);
    canvas.addEventListener('pointerup', handlePreviewPointerUp);
    canvas.addEventListener('pointercancel', handlePreviewPointerUp);
    querySelector('#hatFlipSetting').addEventListener('change', (event) => {
      selectedAccessory.flipX = event.target.checked;
      applySettings();
    });
    querySelector('#weaponFlipSetting').addEventListener('change', (event) => {
      selectedAccessory.weaponFlipX = event.target.checked;
      applySettings();
    });
    querySelector('#resetAccessorySettings').addEventListener('click', resetSelectedAccessory);
    querySelector('#exportAccessorySettings').addEventListener('click', exportSettings);
    querySelector('#copySharedFit').addEventListener('click', copySharedFit);
    querySelector('#importAccessorySettings').addEventListener('click', () => {
      querySelector('#accessorySettingsFile').click();
    });
    querySelector('#accessorySettingsFile').addEventListener('change', importSettings);
    querySelector('#closeAccessoryEditor').addEventListener('click', close);
    modal.addEventListener('click', (event) => {
      if (event.target === modal) close();
    });
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !modal.hidden) close();
    });
  }

  function resetSelectedAccessory() {
    const defaults = defaultSettings.get(selectedAccessory.id);
    if (!defaults) return;
    for (const key of ['hatAnchorX', 'hatAnchorY', 'hatScale', 'weaponPivotX', 'weaponPivotY', 'weaponOffsetX', 'weaponOffsetY', 'weaponScale', 'weaponSwingAngle', 'weaponFlipX']) {
      selectedAccessory[key] = defaults[key];
    }
    selectedAccessory.flipX = defaults.flipX;
    renderSettings();
    applySettings();
  }

  bindEvents();
  return { open, close };
}
