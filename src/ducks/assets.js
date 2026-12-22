// Loads and caches the duck sprite sheets, validates and normalizes duck data,
// and assembles each duck from its colored sprite parts. It also provides
// helpers used to display the composed sprites in the roster and game.
export function createDuckAssets({ sheets, spriteSheet, colors, escapeHtml, assetBaseUrl }) {
  const spriteImages = new Map();
  const accessoryImages = new Map();
  const accessoryBounds = new Map();
  const spriteCache = new Map();
  let accessoryVersion = 0;
  let sheetsReady = false;

  const spriteLoadPromise = Promise.all(Object.entries(sheets).map(([name, source]) => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve([name, image, true]);
    image.onerror = () => resolve([name, image, false]);
    image.src = source;
  }))).then((loadedSheets) => {
    loadedSheets.forEach(([name, image, loaded]) => {
      if (loaded) spriteImages.set(name, image);
    });
    sheetsReady = Object.keys(sheets).every((name) => loadedSheets.find(([loadedName]) => loadedName === name)?.[2]);
    return sheetsReady;
  });

  function normalizeDuck(rawDuck, duckIndex) {
    const body = rawDuck.body || rawDuck.parts || {};
    const stats = rawDuck.stats || {};
    const name = rawDuck.name || rawDuck.displayName || `Unnamed duck ${duckIndex + 1}`;
    const partNames = ['head', 'frontLeft', 'frontRight', 'rearLeft', 'rearRight'];
    const partColors = partNames.map((partName) => String(body[partName] ?? '').toLowerCase());
    const duckColors = Object.fromEntries(partNames.map((partName, index) => [partName, partColors[index]]));
    const duckStats = { strength: stats.strength, health: stats.health, focus: stats.focus };
    const hasRequiredStats = Object.values(duckStats).every((value) => (
      value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value))
    ));
    const hasSpriteColors = partColors.every((colorName) => Object.hasOwn(colors, colorName));

    return {
      id: String(rawDuck._id || rawDuck.id || name + duckIndex),
      name,
      creator: String(rawDuck.assembler || rawDuck.creator || rawDuck.creatorName || 'Unknown creator'),
      description: String(rawDuck.bio || rawDuck.description || ''),
      adjectives: Array.isArray(rawDuck.adjectives) ? rawDuck.adjectives : [],
      colors: duckColors,
      stats: duckStats,
      derpy: !!rawDuck.derpy,
      availableSkins: normalizeAvailableSkins(rawDuck.available_skins || rawDuck.availableSkins || rawDuck.skins),
      equippedSkinId: getSkinId(rawDuck.skin_equiped || rawDuck.skin_equipped || rawDuck.equippedSkin),
      testOnly: isTestDuck(rawDuck, name),
      selectable: hasRequiredStats && hasSpriteColors && sheetsReady,
      missing: [
        ...(!hasRequiredStats ? ['stats'] : []),
        ...(!hasSpriteColors ? ['sprite colors'] : []),
        ...(!sheetsReady ? ['sprite sheets'] : []),
      ],
    };
  }

  function normalizeAvailableSkins(skins) {
    if (!Array.isArray(skins)) return [];
    return skins.map((skin) => {
      if (typeof skin === 'string' || typeof skin === 'number') {
        return { id: String(skin), name: String(skin), slug: '', description: '', image: '', imageMimeType: '' };
      }
      if (!skin || typeof skin !== 'object') return null;
      return {
        id: getSkinId(skin),
        name: String(skin.name || skin.slug || 'Duck skin'),
        slug: String(skin.slug || ''),
        description: String(skin.description || ''),
        image: resolveSkinImage(skin.imagePath || skin.image_path || skin.imageUrl || skin.image_url || skin.image),
        imageMimeType: String(skin.imageMimeType || ''),
      };
    }).filter((skin) => skin?.id);
  }

  function getSkinId(skin) {
    if (typeof skin === 'string' || typeof skin === 'number') return String(skin);
    if (!skin || typeof skin !== 'object') return '';
    return String(skin.skin_id || skin.skinId || skin._id || skin.id || '');
  }

  function resolveSkinImage(imagePath) {
    if (typeof imagePath !== 'string' || !imagePath.trim()) return '';
    try {
      return new URL(imagePath, assetBaseUrl).href;
    } catch {
      return '';
    }
  }

  async function loadAccessoryImages(accessoriesToLoad) {
    const imageEntries = accessoriesToLoad.flatMap((accessory) => [
      ...(accessory.hat ? [[`hat:${accessory.id}`, accessory.hat]] : []),
      ...(accessory.weapon ? [[`weapon:${accessory.id}`, accessory.weapon]] : []),
      ...(accessory.backpack ? [[`backpack:${accessory.id}`, accessory.backpack]] : []),
      ...(accessory.chargedProjectile ? [[`charged:${accessory.id}`, accessory.chargedProjectile]] : []),
    ]).filter(([name]) => !accessoryImages.has(name));
    const loadedImages = await Promise.all(imageEntries.map(([name, source]) => new Promise((resolve) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve([name, image]);
      image.onerror = () => resolve([name, null]);
      image.src = source;
    })));
    for (const [name, image] of loadedImages) {
      if (image) accessoryImages.set(name, image);
    }
  }

  function isTestDuck(rawDuck, name) {
    const hasTestFlag = [rawDuck.test, rawDuck.testOnly, rawDuck.isTest, rawDuck.isTestData, rawDuck.isTestDuck, rawDuck.testDuck]
      .some((flag) => flag === true || flag === 'true');
    const hasTestTag = Array.isArray(rawDuck.tags)
      && rawDuck.tags.some((tag) => String(tag).toLowerCase() === 'test');
    const hasTestName = /(^|[\s_-])test(?:ing)?(?:$|[\s_-]|duck|\d)/i.test(
      `${name} ${rawDuck._id || ''} ${rawDuck.id || ''}`,
    );
    return hasTestFlag || hasTestTag || hasTestName;
  }

  function getDuckGraphic(duck, hatId = '') {
    if (!duck) {
      return '<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="61" rx="34" ry="25" fill="#647586"/><circle cx="52" cy="31" r="23" fill="#647586"/><path d="M69 34l20 7-20 7z" fill="#d89c3e"/></svg>';
    }
    const spriteKey = getSpriteKey(duck.id, hatId);
    if (spriteCache.has(spriteKey)) {
      return `<img class="duck-sprite ${hatId ? 'has-hat' : ''}" src="${spriteCache.get(spriteKey)}" alt="${escapeHtml(duck.name)}">`;
    }

    const colorRows = { red: 1, green: 2, yellow: 3, purple: 4, blue: 5, brown: 6, pink: 7 };
    const canvas = document.createElement('canvas');
    canvas.width = hatId ? spriteSheet.canvasWidth + 60 : spriteSheet.canvasWidth;
    canvas.height = hatId ? spriteSheet.canvasHeight + 92 : spriteSheet.canvasHeight;
    const context = canvas.getContext('2d');
    context.scale(spriteSheet.scale, spriteSheet.scale);
    if (hatId) context.translate(15, 46);
    const drawSpritePart = (image, colorName, x, y, width, height) => {
      if (!image) return;
      const row = colorRows[colorName] || 1;
      context.drawImage(image, 0, row * spriteSheet.cellHeight, spriteSheet.sourceWidth, spriteSheet.cellHeight, x, y, width, height);
    };

    context.fillStyle = '#0b1319';
    context.globalAlpha = 0.4;
    context.beginPath();
    context.ellipse(58, 103, 47, 5, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    drawSpritePart(spriteImages.get('back'), duck.colors.rearLeft, -12, 34, 100, 66);
    drawSpritePart(spriteImages.get('front'), duck.colors.frontLeft, 24, 34, 100, 66);
    drawSpritePart(spriteImages.get(duck.derpy ? 'derpy' : 'normal'), duck.colors.head, 44, -2, 84, 60);

    const accessory = accessories.find((candidate) => candidate.id === hatId);
    const hatImage = accessoryImages.get(`hat:${hatId}`);
    if (hatImage && accessory) drawFittedHat(context, hatImage, accessory);

    const imageData = canvas.toDataURL('image/png');
    spriteCache.set(spriteKey, imageData);
    return `<img class="duck-sprite ${hatId ? 'has-hat' : ''}" src="${imageData}" alt="${escapeHtml(duck.name)}">`;
  }

  function drawFittedHat(context, image, accessory) {
    const bounds = getVisibleBounds(image, `hat:${accessory.id}`);
    const aspectRatio = bounds.width / bounds.height;
    const width = Math.min(96, 56 * aspectRatio) * accessory.hatScale;
    const height = width / aspectRatio;
    const left = accessory.hatAnchorX - width / 2;
    if (accessory.flipX) {
      context.save();
      context.translate(accessory.hatAnchorX * 2, 0);
      context.scale(-1, 1);
    }
    context.drawImage(
      image,
      bounds.left,
      bounds.top,
      bounds.width,
      bounds.height,
      left,
      accessory.hatAnchorY - height,
      width,
      height,
    );
    if (accessory.flipX) context.restore();
  }

  function getVisibleBounds(image, imageId) {
    if (accessoryBounds.has(imageId)) return accessoryBounds.get(imageId);
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = canvas.width;
    let right = 0;
    let top = canvas.height;
    let bottom = 0;
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        if (!pixels[(y * canvas.width + x) * 4 + 3]) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    const bounds = { left, top, width: right - left + 1, height: bottom - top + 1 };
    accessoryBounds.set(imageId, bounds);
    return bounds;
  }

  function getSpriteKey(duckId, hatId = '') {
    return hatId ? `${duckId}:${hatId}:${accessoryVersion}` : duckId;
  }

  function invalidateAccessorySprites() {
    accessoryVersion += 1;
    for (const key of spriteCache.keys()) {
      if (key.includes(':')) spriteCache.delete(key);
    }
  }

  return {
    get spriteSheetsReady() { return sheetsReady; },
    spriteCache,
    accessoryImages,
    getVisibleBounds,
    invalidateAccessorySprites,
    getSpriteKey,
    spriteLoadPromise,
    loadAccessoryImages,
    normalizeDuck,
    getDuckGraphic,
  };
}
