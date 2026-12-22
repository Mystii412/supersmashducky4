// Canvas presentation layer for the live match. It reads the current runtime
// state and draws stage art, duck sprites and poses, combat effects, items,
// and overlays; game rules and networking are handled by separate modules.
import { ARENA, CAMERA, ITEMS, KO_EFFECT, SPAWN_PLATFORM, SPRITE_SHEET, TIMING, VFX, getStageLayout } from '../config.js';
import { drawStageBackground } from './stage-art.js';

export function createBattleRenderer({ runtime, querySelector, backgroundImages, spriteCache, getSpriteKey, getDuckGraphic, accessoryImages, accessories, getVisibleBounds }) {
  const renderImages = new Map();
  let cameraLeft = 0;
  let cameraZoom = 1;

  function drawGrinchTrees(context, treeZones = []) {
    for (const tree of treeZones || []) drawGrinchTree(context, tree);
  }

  function drawGrinchTree(context, tree) {
    context.save();
    context.globalAlpha = Math.min(1, tree.life / 90);
    context.translate(tree.x, tree.y);
    context.fillStyle = '#62d97518';
    context.strokeStyle = '#79e99466';
    context.lineWidth = 2;
    context.beginPath();
    context.ellipse(0, 19, tree.radius, 19, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.shadowColor = '#62d975';
    context.shadowBlur = 18;
    context.fillStyle = '#7a4a2a';
    context.fillRect(-5, 2, 10, 20);
    context.fillStyle = '#147647';
    for (let branch = 0; branch < 3; branch += 1) {
      const top = -58 + branch * 22;
      context.beginPath();
      context.moveTo(0, top);
      context.lineTo(-25 + branch * 5, top + 31);
      context.lineTo(25 - branch * 5, top + 31);
      context.closePath();
      context.fill();
    }
    context.fillStyle = '#ffe57a';
    context.beginPath();
    context.arc(0, -59, 5, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawBattle() {
    const canvas = querySelector('#arenaCanvas');
    const context = canvas.getContext('2d');
    const time = runtime.game.elapsedTime || performance.now() / 1000;
    const stage = runtime.game.stageLayout || getStageLayout(runtime.game.stageId);
    const camera = getCameraView(stage, runtime.game.entities);
    cameraLeft = camera.left;
    cameraZoom = camera.zoom;

    context.clearRect(0, 0, ARENA.width, ARENA.height);
    context.save();
    context.translate(ARENA.width / 2, ARENA.height / 2);
    context.scale(cameraZoom, cameraZoom);
    context.translate(-cameraLeft - ARENA.width / (2 * cameraZoom), -ARENA.height / 2);
    applyScreenShake(context, runtime.game.shake);

    drawStageBackground(context, stage, backgroundImages, time);
    drawStageHazard(context, runtime.game.hazard, stage, time);
    drawStagePlatforms(context, stage);
    drawGrinchTrees(context, runtime.game.treeZones);
    drawSpawnPlatforms(context, runtime.game.entities);
    drawSmashBall(context, runtime.game.smashBall);
    drawItems(context, runtime.game.items);
    drawProjectiles(context, runtime.game.projectiles);
    drawFighters(context, runtime.game.entities);
    drawWeaponProjectiles(context, runtime.game.projectiles);
    drawParticles(context, runtime.game.particles);
    drawFinalSmash(context, runtime.game.cinematic, runtime.game.entities, stage);

    // The outer save/restore contains the shake transform and any canvas state changes.
    context.restore();
    drawSideKOEffects(context, runtime.game.koEffects);
  }

  function drawStageHazard(context, hazard, stage, time) {
    if (!hazard || hazard.timer <= 0) return;
    context.save();
    context.globalAlpha = Math.min(0.3, hazard.timer / 180);
    context.strokeStyle = hazard.type === 'updraft' ? '#b7f4ff' : '#ffe19a';
    context.lineWidth = 3;
    for (let streak = 0; streak < 12; streak += 1) {
      const progress = (time * 90 + streak * 83) % stage.width;
      const x = hazard.direction < 0 ? stage.width - progress : progress;
      const y = 55 + (streak * 37) % Math.max(100, stage.floorY - 70);
      context.beginPath();
      if (hazard.type === 'updraft') {
        context.moveTo(x, y + 22);
        context.lineTo(x, y - 22);
      } else {
        context.moveTo(x, y);
        context.lineTo(x - hazard.direction * 38, y);
      }
      context.stroke();
    }
    context.restore();
  }

  function getCameraView(stage, fighters) {
    const activeFighters = fighters.filter((fighter) => !fighter.eliminated && fighter.respawn <= 0);
    const fighterPositions = activeFighters.map((fighter) => fighter.x);
    const fighterSpan = fighterPositions.length
      ? Math.max(...fighterPositions) - Math.min(...fighterPositions) + CAMERA.zoomOutMargin
      : ARENA.width;
    const minimumZoom = Math.min(1, Math.max(CAMERA.minimumZoom, ARENA.width / stage.width));
    const targetZoom = Math.max(minimumZoom, Math.min(1, ARENA.width / fighterSpan));
    const viewportWidth = ARENA.width / targetZoom;
    const center = fighterPositions.length
      ? (Math.min(...fighterPositions) + Math.max(...fighterPositions)) / 2
      : viewportWidth / 2;
    const targetLeft = Math.max(0, Math.min(stage.width - viewportWidth, center - viewportWidth / 2));

    cameraZoom += (targetZoom - cameraZoom) * CAMERA.smoothing;
    cameraLeft += (targetLeft - cameraLeft) * CAMERA.smoothing;
    cameraLeft = Math.max(0, Math.min(stage.width - ARENA.width / cameraZoom, cameraLeft));
    return { left: cameraLeft, zoom: cameraZoom };
  }

  function drawSideKOEffects(context, effects = []) {
    for (const effect of effects) drawSideKOBlast(context, effect);
  }

  function drawSideKOBlast(context, effect) {
    const lifeRatio = effect.life / effect.max;
    const direction = effect.side === 'left' ? 1 : -1;
    const edgeX = effect.side === 'left' ? 0 : ARENA.width;
    const blastRadius = KO_EFFECT.startingRadius + (1 - lifeRatio) * (KO_EFFECT.blastRadius - KO_EFFECT.startingRadius);
    const beamLength = KO_EFFECT.startingBeamLength + (1 - lifeRatio) * KO_EFFECT.growingBeamLength;
    drawKOBeam(context, effect, edgeX, direction, beamLength, lifeRatio);
    drawKORings(context, effect, edgeX, blastRadius, lifeRatio);
  }

  function drawKOBeam(context, effect, edgeX, direction, beamLength, lifeRatio) {
    const beam = context.createLinearGradient(edgeX, effect.y, edgeX + direction * beamLength, effect.y);
    beam.addColorStop(0, `rgba(255,240,230,${lifeRatio})`);
    beam.addColorStop(0.24, `rgba(255,35,20,${lifeRatio})`);
    beam.addColorStop(1, 'rgba(160,0,20,0)');
    context.save();
    context.globalAlpha = lifeRatio;
    context.fillStyle = beam;
    context.shadowColor = '#ff2018';
    context.shadowBlur = KO_EFFECT.beamShadow;
    context.fillRect(Math.min(edgeX, edgeX + direction * beamLength), effect.y - KO_EFFECT.beamHalfHeight, beamLength, KO_EFFECT.beamHalfHeight * 2);
    context.restore();
  }

  function drawKORings(context, effect, edgeX, blastRadius, lifeRatio) {
    const blast = context.createRadialGradient(edgeX, effect.y, 5, edgeX, effect.y, blastRadius);
    blast.addColorStop(0, '#fff7dc');
    blast.addColorStop(0.13, '#ffca61');
    blast.addColorStop(0.43, '#ff321b');
    blast.addColorStop(0.78, '#c50020dd');
    blast.addColorStop(1, '#70001800');
    context.save();
    context.globalAlpha = lifeRatio;
    context.fillStyle = blast;
    context.beginPath();
    context.arc(edgeX, effect.y, blastRadius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#ff3928';
    context.lineWidth = KO_EFFECT.outerRingWidth;
    context.shadowBlur = 30;
    context.beginPath();
    context.arc(edgeX, effect.y, blastRadius * KO_EFFECT.outerRingScale, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = '#ffad61';
    context.lineWidth = KO_EFFECT.innerRingWidth;
    context.beginPath();
    context.arc(edgeX, effect.y, blastRadius * KO_EFFECT.innerRingScale, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  function drawStagePlatforms(context, stage) {
    if (stage.hidePlatforms && !runtime.showPlatforms) return;
    const visiblePlatforms = [...stage.platforms, { x: stage.playableLeft, w: stage.playableRight - stage.playableLeft, y: stage.floorY }];
    for (const platform of visiblePlatforms) {
      context.save();
      if (platform.kind === 'wall') {
        context.fillStyle = '#a95527';
        context.shadowColor = '#ff9b4d';
        context.shadowBlur = 13;
        context.beginPath();
        context.roundRect(platform.x, platform.y, platform.w, platform.h, 5);
        context.fill();
        context.restore();
        continue;
      }
      context.shadowColor = platform.solid ? '#73d8e8' : '#243b4a';
      context.shadowBlur = 13;
      const fill = context.createLinearGradient(0, platform.y, 0, platform.y + 17);
      fill.addColorStop(0, platform.solid ? '#27616b' : '#526a79');
      fill.addColorStop(1, platform.solid ? '#17353b' : '#172633');
      context.fillStyle = fill;
      context.beginPath();
      context.roundRect(platform.x, platform.y, platform.w, 17, 5);
      context.fill();
      context.shadowBlur = 0;
      context.restore();
    }
  }

  function applyScreenShake(context, shakeAmount) {
    if (shakeAmount <= 0) return;
    context.translate(
      (Math.random() - 0.5) * shakeAmount,
      (Math.random() - 0.5) * shakeAmount,
    );
  }

  function drawSmashBall(context, smashBall) {
    if (!smashBall) return;

    const bob = Math.sin(performance.now() / 110) * 5;
    const centerY = smashBall.y + bob;
    context.save();
    context.shadowColor = '#d36bff';
    context.shadowBlur = 30;

    const aura = context.createRadialGradient(
      smashBall.x, centerY, 3,
      smashBall.x, centerY, 37,
    );
    aura.addColorStop(0, '#fffde8');
    aura.addColorStop(0.35, '#fff4ff');
    aura.addColorStop(0.58, '#f05bdf');
    aura.addColorStop(0.8, '#42dfff');
    aura.addColorStop(1, '#8a4cff00');
    context.fillStyle = aura;
    context.beginPath();
    context.arc(smashBall.x, centerY, 38, 0, Math.PI * 2);
    context.fill();

    context.shadowBlur = 0;
    drawRainbowSmashBallDisc(context, smashBall.x, centerY);
    context.strokeStyle = '#fff3ff';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(smashBall.x, centerY, 19, 0, Math.PI * 2);
    context.stroke();
    drawSmashBallStar(context, smashBall.x, centerY);

    context.fillStyle = '#241c31';
    context.font = '900 10px system-ui,sans-serif';
    context.textAlign = 'center';
    context.fillText(String(smashBall.hp), smashBall.x, centerY + 3);
    context.restore();
  }

  function drawRainbowSmashBallDisc(context, centerX, centerY) {
    const rotation = performance.now() / VFX.smashBallRainbowRotationMs;
    if (context.createConicGradient) {
      const rainbow = context.createConicGradient(rotation, centerX, centerY);
      rainbow.addColorStop(0, '#ff4f83');
      rainbow.addColorStop(0.17, '#ffad42');
      rainbow.addColorStop(0.34, '#fff06a');
      rainbow.addColorStop(0.51, '#54e58b');
      rainbow.addColorStop(0.68, '#48dfff');
      rainbow.addColorStop(0.84, '#7869ff');
      rainbow.addColorStop(1, '#ff4f83');
      context.fillStyle = rainbow;
      context.beginPath();
      context.arc(centerX, centerY, VFX.smashBallRainbowRadius, 0, Math.PI * 2);
      context.fill();
      return;
    }
    const rainbowColors = ['#ff4f83', '#ffad42', '#fff06a', '#54e58b', '#48dfff', '#7869ff'];
    rainbowColors.forEach((color, colorIndex) => {
      const startAngle = rotation + colorIndex * Math.PI / 3;
      context.strokeStyle = color;
      context.lineWidth = 5;
      context.beginPath();
      context.arc(centerX, centerY, VFX.smashBallRainbowRadius, startAngle, startAngle + Math.PI / 3 + 0.03);
      context.stroke();
    });
  }

  function drawSmashBallStar(context, centerX, centerY) {
    context.fillStyle = '#fff9db';
    context.beginPath();
    for (let pointIndex = 0; pointIndex < 10; pointIndex++) {
      const angle = -Math.PI / 2 + pointIndex * Math.PI / 5;
      const radius = pointIndex % 2 ? 7 : 15;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      if (pointIndex === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.fill();
  }

  function drawProjectiles(context, projectiles = []) {
    for (const projectile of projectiles) drawProjectile(context, projectile);
  }

  function drawProjectile(context, projectile) {
    if (projectile.kind === 'isaac-puddle') {
      drawIsaacPuddle(context, projectile);
      return;
    }
    if (projectile.kind === 'bomb' || projectile.kind === 'banana' || projectile.kind === 'isaac-throwable') {
      drawThrownItem(context, projectile);
      return;
    }
    if (projectile.weaponId && projectile.showWeaponSprite !== false) return;
    const glow = context.createRadialGradient(
      projectile.x - 4, projectile.y - 5, 2,
      projectile.x, projectile.y, projectile.radius + 5,
    );
    glow.addColorStop(0, '#fffde2');
    glow.addColorStop(0.25, projectile.color);
    glow.addColorStop(1, projectile.color + '00');

    context.save();
    context.strokeStyle = projectile.color;
    const isGunshot = projectile.kind === 'bullet';
    context.lineWidth = isGunshot ? VFX.gunTrailWidth : 4;
    context.shadowColor = projectile.color;
    context.shadowBlur = isGunshot ? VFX.gunTrailGlow : 22;
    context.beginPath();
    context.moveTo(projectile.x - projectile.vx * 3, projectile.y);
    context.lineTo(projectile.x, projectile.y);
    context.stroke();

    context.fillStyle = glow;
    context.beginPath();
    context.arc(projectile.x, projectile.y, projectile.radius + 5, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#fff9d9';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(projectile.x, projectile.y, projectile.radius * 0.58, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  function drawWeaponProjectiles(context, projectiles = []) {
    for (const projectile of projectiles) {
      if (projectile.weaponId && projectile.showWeaponSprite !== false) drawWeaponProjectile(context, projectile);
    }
  }

  function drawWeaponProjectile(context, projectile) {
    const imageKind = projectile.spriteType === 'charged' ? 'charged' : 'weapon';
    const image = accessoryImages.get(`${imageKind}:${projectile.weaponId}`);
    if (!image?.complete) return false;
    const accessory = accessories.find((candidate) => candidate.id === projectile.weaponId);
    const moveSetId = accessory?.moveSetId;
    const bounds = getVisibleBounds(image, `${imageKind}:${projectile.weaponId}`);
    const maxWidth = projectile.spriteType === 'charged' ? 64 : moveSetId === 'santa' ? 68 : 62;
    const maxHeight = projectile.spriteType === 'charged' ? 62 : moveSetId === 'klin' ? 76 : 68;
    const scale = Math.min(maxWidth / bounds.width, maxHeight / bounds.height)
      * (projectile.scale || 1) * (accessory?.weaponScale || 1);
    context.save();
    context.translate(projectile.x, projectile.y);
    if (moveSetId === 'klin' || projectile.spriteType === 'charged'
        || projectile.kind === 'boomerang') context.rotate(Math.atan2(projectile.vy, projectile.vx));
    if (accessory?.weaponFlipX) context.scale(-1, 1);
    context.shadowColor = projectile.color;
    context.shadowBlur = 14;
    context.drawImage(
      image,
      bounds.left,
      bounds.top,
      bounds.width,
      bounds.height,
      -bounds.width * scale / 2,
      -bounds.height * scale / 2,
      bounds.width * scale,
      bounds.height * scale,
    );
    context.restore();
    return true;
  }

  function drawIsaacPuddle(context, puddle) {
    const opacity = Math.min(ITEMS.isaacTrapMaxOpacity, puddle.life / ITEMS.isaacTrapFadeDuration);
    context.save();
    context.globalAlpha = opacity;
    context.fillStyle = '#ff7045';
    context.shadowColor = '#ff7045';
    context.shadowBlur = 18;
    context.beginPath();
    context.ellipse(puddle.x, puddle.y, puddle.radius, ITEMS.isaacTrapVisualHeight, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#ffd0a0';
    context.lineWidth = 2;
    context.stroke();
    context.restore();
  }

  function drawThrownItem(context, projectile) {
    context.save();
    context.strokeStyle = projectile.color;
    context.lineWidth = 3;
    context.shadowColor = projectile.color;
    context.shadowBlur = 15;
    context.beginPath();
    context.moveTo(projectile.x - projectile.vx * 2, projectile.y - projectile.vy * 2);
    context.lineTo(projectile.x, projectile.y);
    context.stroke();
    const itemType = projectile.kind === 'isaac-throwable' ? 'isaac' : projectile.kind;
    drawItemIcon(context, itemType, projectile.x, projectile.y, 0.9);
    context.restore();
  }

  function drawItems(context, items = []) {
    for (const item of items) {
      context.save();
      context.translate(item.x, item.y + Math.sin(performance.now() / 140 + item.x) * 3);
      context.shadowColor = item.type === 'star' ? '#ffe65a' : '#ff8954';
      context.shadowBlur = 18;
      context.fillStyle = '#172431dd';
      context.beginPath();
      context.arc(0, 0, 22, 0, Math.PI * 2);
      context.fill();
      drawItemIcon(context, item.type, 0, 0, 1);
      context.restore();
    }
  }

  function drawItemIcon(context, type, x, y, scale) {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    context.lineWidth = 2.5;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = '#273342';
    const iconDrawers = {
      blaster: drawBlasterIcon,
      bomb: drawBombIcon,
      banana: drawBananaIcon,
      sword: drawSwordIcon,
      heart: drawHeartIcon,
      shield: drawShieldIcon,
      isaac: drawIsaacIcon,
      spring: drawSpringIcon,
      gust: drawGustIcon,
    };
    (iconDrawers[type] || drawStarIcon)(context);
    context.restore();
  }

  function drawBlasterIcon(context) {
    context.fillStyle = '#82dfc1';
    context.beginPath();
    context.roundRect(-16, -7, 25, 14, 4);
    context.roundRect(4, -4, 15, 7, 2);
    context.roundRect(-9, 4, 8, 11, 2);
    context.fill();
    context.stroke();
  }

  function drawBombIcon(context) {
    context.fillStyle = '#e84f48';
    context.beginPath();
    context.arc(0, 3, 12, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(2, -9);
    context.lineTo(7, -16);
    context.stroke();
    context.fillStyle = '#ffd95b';
    context.beginPath();
    context.arc(8, -17, 3, 0, Math.PI * 2);
    context.fill();
  }

  function drawSwordIcon(context) {
    context.fillStyle = '#c9f7ff';
    context.beginPath();
    context.moveTo(-2, 9);
    context.lineTo(8, -13);
    context.lineTo(15, -18);
    context.lineTo(12, -9);
    context.lineTo(3, 12);
    context.closePath();
    context.fill();
    context.stroke();
    context.strokeStyle = '#ffd76b';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-6, 3);
    context.lineTo(7, 8);
    context.moveTo(-4, 5);
    context.lineTo(-8, 12);
    context.stroke();
  }

  function drawBananaIcon(context) {
    context.fillStyle = '#ffd84c';
    context.beginPath();
    context.moveTo(-13, -8);
    context.quadraticCurveTo(1, 4, 13, -10);
    context.quadraticCurveTo(9, 12, -4, 13);
    context.quadraticCurveTo(-13, 5, -13, -8);
    context.fill();
    context.stroke();
  }

  function drawHeartIcon(context) {
    context.fillStyle = '#ff6582';
    context.beginPath();
    context.moveTo(0, 13);
    context.bezierCurveTo(-19, 1, -11, -13, 0, -6);
    context.bezierCurveTo(11, -13, 19, 1, 0, 13);
    context.fill();
    context.stroke();
  }

  function drawShieldIcon(context) {
    context.fillStyle = '#75d9ff';
    context.beginPath();
    context.moveTo(0, -14);
    context.lineTo(12, -9);
    context.lineTo(10, 5);
    context.lineTo(0, 14);
    context.lineTo(-10, 5);
    context.lineTo(-12, -9);
    context.closePath();
    context.fill();
    context.stroke();
  }

  function drawIsaacIcon(context) {
    context.fillStyle = '#f2c18c';
    context.beginPath();
    context.arc(0, 1, 11, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = '#d84935';
    context.beginPath();
    context.moveTo(-12, -3);
    context.lineTo(-8, -14);
    context.lineTo(-2, -10);
    context.lineTo(3, -16);
    context.lineTo(9, -9);
    context.lineTo(13, -3);
    context.lineTo(7, -5);
    context.lineTo(0, -7);
    context.lineTo(-7, -5);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = '#303444';
    context.beginPath();
    context.arc(-4, 1, 1.4, 0, Math.PI * 2);
    context.arc(4, 1, 1.4, 0, Math.PI * 2);
    context.fill();
  }

  function drawSpringIcon(context) {
    context.strokeStyle = '#54c979';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(-12, 10);
    context.lineTo(12, 10);
    context.lineTo(-10, 2);
    context.lineTo(10, -5);
    context.lineTo(-8, -12);
    context.lineTo(8, -12);
    context.stroke();
  }

  function drawGustIcon(context) {
    context.strokeStyle = '#8de8ff';
    context.lineWidth = 4;
    for (const height of [-7, 0, 7]) {
      context.beginPath();
      context.moveTo(-14, height);
      context.bezierCurveTo(-3, height - 4, 3, height + 4, 14, height);
      context.stroke();
    }
  }

  function drawStarIcon(context) {
    context.fillStyle = '#ffe65a';
    context.beginPath();
    for (let pointIndex = 0; pointIndex < 10; pointIndex++) {
      const angle = -Math.PI / 2 + pointIndex * Math.PI / 5;
      const radius = pointIndex % 2 ? 6 : 14;
      const pointX = Math.cos(angle) * radius;
      const pointY = Math.sin(angle) * radius;
      if (pointIndex === 0) context.moveTo(pointX, pointY);
      else context.lineTo(pointX, pointY);
    }
    context.closePath();
    context.fill();
    context.stroke();
  }

  function drawFighters(context, fighters) {
    for (const fighter of fighters) drawFighter(context, fighter);
  }

  function drawSpawnPlatforms(context, fighters) {
    for (const fighter of fighters) {
      if (fighter.eliminated || fighter.respawn > 0 || fighter.spawnPlatformTimer <= 0) continue;
      const platformTop = fighter.y + 38;
      context.save();
      context.shadowColor = '#8beaff';
      context.shadowBlur = 18;
      context.fillStyle = '#183c58dd';
      context.fillRect(fighter.x - SPAWN_PLATFORM.width / 2, platformTop, SPAWN_PLATFORM.width, 12);
      context.fillStyle = '#c9f8ff';
      context.fillRect(fighter.x - SPAWN_PLATFORM.width / 2 + 7, platformTop, SPAWN_PLATFORM.width - 14, 3);
      context.restore();
    }
  }

  function drawFighter(context, fighter) {
    if (fighter.eliminated || fighter.respawn > 0) return;

    const duck = runtime.ducks.find((candidate) => candidate.id === fighter.duckId) || fighter.duckProfile;
    const pose = getFighterPose(fighter);
    drawFighterShadow(context, fighter);
    drawSpawnProtection(context, fighter);
    if (fighter.overshield > 0) drawOvershield(context, fighter);
    if (fighter.guarding && fighter.guard > 0) drawGuardBubble(context, fighter);
    if (fighter.jumpStyle === 3 && fighter.jumpPose > 0) drawThirdJumpAura(context, fighter);
    if (fighter.flash > 0) drawHitFlash(context, fighter);
    drawFighterArtwork(context, fighter, duck, pose);
    drawHeldSword(context, fighter, pose);
    drawDuckFeet(context, fighter, pose);
    drawDirectionalKick(context, fighter);
    drawAttackArc(context, fighter, pose.attackProgress, pose.lunge);
    drawSmashWindup(context, fighter);
    drawFighterLabel(context, fighter);
    drawLedgeHangTimer(context, fighter);
  }

  function drawHeldSword(context, fighter, pose) {
    if (fighter.weapon?.type !== 'sword' && fighter.attackType !== 'sword-swing') return;
    const attackProgress = 1 - fighter.attackTimer / Math.max(1, fighter.attackDuration);
    const swingAngle = fighter.attackType === 'sword-swing' ? -1.05 + attackProgress * 2.15 : -0.48;
    context.save();
    context.translate(fighter.x + fighter.facing * (20 + pose.lunge), fighter.y + 3 + pose.bob);
    context.scale(fighter.facing, 1);
    context.rotate(swingAngle);
    context.shadowColor = '#8deeff';
    context.shadowBlur = 12;
    const blade = context.createLinearGradient(0, 0, 13, -58);
    blade.addColorStop(0, '#b6edfa');
    blade.addColorStop(0.55, '#fff');
    blade.addColorStop(1, '#73d8f5');
    context.fillStyle = blade;
    context.beginPath();
    context.moveTo(-3, -3);
    context.lineTo(8, -49);
    context.lineTo(15, -60);
    context.lineTo(14, -45);
    context.lineTo(4, 1);
    context.closePath();
    context.fill();
    context.fillStyle = '#f2bd52';
    context.fillRect(-8, -5, 20, 5);
    context.fillStyle = '#704322';
    context.fillRect(-2, -2, 5, 17);
    context.restore();
  }

  function drawLedgeHangTimer(context, fighter) {
    if (!fighter.ledgeGrabbed || fighter.ledgeHangTimer <= 0) return;
    const secondsLeft = Math.ceil(fighter.ledgeHangTimer / TIMING.simulationFramesPerSecond);
    context.save();
    context.fillStyle = '#101b28e8';
    context.strokeStyle = secondsLeft <= 3 ? '#ff7b67' : '#ffe38a';
    context.lineWidth = 2;
    context.beginPath();
    context.roundRect(fighter.x - 19, fighter.y - 104, 38, 19, 8);
    context.fill();
    context.stroke();
    context.fillStyle = '#fff8e2';
    context.font = '900 11px system-ui,sans-serif';
    context.textAlign = 'center';
    context.fillText(`${secondsLeft}s`, fighter.x, fighter.y - 90);
    context.restore();
  }

  function drawDuckFeet(context, fighter, pose) {
    const centerX = fighter.x + pose.lunge * fighter.facing;
    const footY = fighter.y + 32 * pose.scaleY + pose.bob;
    const footSpread = fighter.grounded ? 14 : 11;
    const footDrop = fighter.grounded ? Math.sin(fighter.walkPhase * 2) * 2 : 4;
    context.save();
    context.translate(centerX, footY);
    context.rotate(pose.tilt * 0.35);
    context.strokeStyle = '#8e4f20';
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.fillStyle = '#f2a43b';
    for (const side of [-1, 1]) {
      context.strokeStyle = '#8e4f20';
      context.beginPath();
      context.moveTo(side * footSpread, -7);
      context.lineTo(side * footSpread, footDrop - 2);
      context.stroke();
      context.beginPath();
      context.moveTo(side * footSpread - 8, footDrop - 2);
      context.quadraticCurveTo(side * footSpread + 2, footDrop - 8, side * footSpread + 9, footDrop - 1);
      context.lineTo(side * footSpread + 12, footDrop + 3);
      context.lineTo(side * footSpread - 11, footDrop + 3);
      context.closePath();
      context.fill();
      context.stroke();
      for (let toeIndex = 0; toeIndex < 3; toeIndex++) {
        const toeX = side * footSpread - 7 + toeIndex * 7;
        context.beginPath();
        context.moveTo(toeX, footDrop + 1);
        context.lineTo(toeX + 1, footDrop + 4);
        context.stroke();
      }
    }
    context.restore();
  }

  function drawDirectionalKick(context, fighter) {
    const isAerial = fighter.attackType.startsWith('air-');
    const isDownKick = fighter.attackType.includes('down');
    if ((!isAerial && !isDownKick) || fighter.attackWarmup > 0) return;
    const directionY = isDownKick ? 1 : fighter.attackType === 'air-up' ? -1 : 0.2;
    const directionX = fighter.facing * (fighter.attackType === 'air-neutral' ? 0.65 : isDownKick ? 0.35 : 1);
    context.save();
    context.strokeStyle = '#ffc55b';
    context.shadowColor = '#ff9d35';
    context.shadowBlur = 17;
    context.lineWidth = 11;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(fighter.x + fighter.facing * 7, fighter.y + 17);
    context.lineTo(fighter.x + directionX * 44, fighter.y + 17 + directionY * 32);
    context.stroke();
    context.restore();
  }

  function drawSpawnProtection(context, fighter) {
    if (fighter.invuln <= 0) return;
    context.save();
    context.globalAlpha = 0.45 + Math.sin(performance.now() / 55) * 0.15;
    context.strokeStyle = '#9beaff';
    context.lineWidth = fighter.spawnPlatformTimer > 0 ? 3 : 2;
    context.setLineDash(fighter.spawnPlatformTimer > 0 ? [7, 5] : []);
    context.shadowColor = '#5ddcff';
    context.shadowBlur = 16;
    context.beginPath();
    context.ellipse(fighter.x, fighter.y, 48, 53, 0, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  function getFighterPose(fighter) {
    const attackProgress = fighter.attackDuration
      ? 1 - fighter.attackTimer / fighter.attackDuration
      : 0;
    const isAttacking = !!fighter.attackType;
    const pose = { attackProgress, ...getGroundPose(fighter), lunge: 0 };

    if (isAttacking) {
      Object.assign(pose, getAttackPose(fighter, attackProgress));
    } else if (fighter.jumpPose > 0) {
      Object.assign(pose, getJumpPose(fighter));
    } else if (!fighter.grounded && !fighter.ledgeGrabbed) {
      Object.assign(pose, getAirPose(fighter));
    } else if (fighter.ledgeGrabbed) {
      Object.assign(pose, getLedgePose(fighter));
    }

    if (fighter.hitstun > 0) Object.assign(pose, getHitstunPose());
    return applyLandingSquash(pose, fighter.landSquash);
  }

  function getGroundPose(fighter) {
    if (!fighter.grounded) return { bob: 0, tilt: 0, scaleX: 1, scaleY: 1 };
    const idleTime = performance.now() / 320 + fighter.slot;
    if (Math.abs(fighter.vx) > 0.4) {
      return {
        bob: Math.sin(fighter.walkPhase || 0) * Math.min(3, Math.abs(fighter.vx) * 0.6)
          - Math.abs(Math.sin(fighter.walkPhase * 2)) * 2,
        tilt: Math.sin(fighter.walkPhase * 2) * 0.055,
        scaleX: 1,
        scaleY: 1,
      };
    }
    return { bob: Math.sin(idleTime) * 1.8, tilt: 0, scaleX: 1, scaleY: 1 + Math.sin(idleTime) * 0.014 };
  }

  function getAirPose(fighter) {
    return {
      scaleX: 0.94,
      scaleY: fighter.vy > 0 ? 1.11 : 0.96,
      tilt: Math.max(-0.2, Math.min(0.2, fighter.vx * 0.018)),
    };
  }

  function getLedgePose(fighter) {
    return {
      bob: Math.sin(performance.now() / 110) * 2,
      tilt: fighter.ledgeSide * 0.18,
      scaleX: 0.94,
      scaleY: 1.06,
    };
  }

  function getHitstunPose() {
    return { tilt: -0.25, scaleX: 0.9, scaleY: 1.08 };
  }

  function applyLandingSquash(pose, landSquash) {
    if (landSquash <= 0) return pose;
    const squash = Math.min(0.16, landSquash * 0.018);
    return { ...pose, scaleX: pose.scaleX + squash, scaleY: pose.scaleY - squash };
  }

  function getAttackPose(fighter, progress) {
    if (fighter.attackType.startsWith('jab')) {
      return {
        lunge: Math.sin(Math.min(1, progress * 1.2) * Math.PI) * 11,
        tilt: 0.13 + Math.sin(progress * Math.PI) * 0.12,
        scaleX: 0.9,
        scaleY: 1.08,
      };
    }
    if (fighter.attackType.startsWith('smash')) {
      if (fighter.attackWarmup > 0) {
        return {
          lunge: -fighter.facing * 8,
          tilt: fighter.attackType.includes('down') ? -0.24 : 0.3,
          scaleX: 1.08,
          scaleY: 0.91,
        };
      }
      return {
        lunge: Math.sin(Math.min(1, progress * 1.35) * Math.PI) * 19,
        tilt: fighter.attackType.includes('up') ? -0.42 : fighter.attackType.includes('down') ? 0.5 : 0.2,
        scaleX: 0.82,
        scaleY: 1.17,
      };
    }
    if (fighter.attackType === 'sword-swing') {
      return {
        lunge: Math.sin(progress * Math.PI) * 8,
        tilt: 0.08 + Math.sin(progress * Math.PI) * 0.12,
        scaleX: 0.92,
        scaleY: 1.05,
      };
    }
    if (fighter.attackType === 'special') {
      return { lunge: Math.sin(progress * Math.PI) * 9, tilt: -0.16, scaleX: 0.92, scaleY: 1.1 };
    }
    return { lunge: 0, tilt: 0, scaleX: 1, scaleY: 1 };
  }

  function getJumpPose(fighter) {
    const jumpDuration = fighter.jumpStyle === 3 ? 28 : 18;
    const progress = 1 - fighter.jumpPose / jumpDuration;
    if (fighter.jumpStyle === 3) {
      return { tilt: progress * Math.PI * 2, scaleX: 0.86, scaleY: 1.14 };
    }
    if (fighter.jumpStyle === 2) {
      return { tilt: Math.sin(progress * Math.PI) * 0.32, scaleX: 0.9, scaleY: 1.12 };
    }
    return { tilt: -0.12, scaleX: 0.84, scaleY: 1.2 };
  }

  function drawFighterShadow(context, fighter) {
    const floorY = runtime.game.stageLayout?.floorY || ARENA.floorY;
    const shadowScale = Math.max(0.35, 1 - Math.max(0, floorY - fighter.y) * 0.002);
    context.fillStyle = '#07111a88';
    context.beginPath();
    context.ellipse(fighter.x, Math.min(floorY, fighter.y + 38), 35 * shadowScale, 7 * shadowScale, 0, 0, Math.PI * 2);
    context.fill();
  }

  function drawGuardBubble(context, fighter) {
    context.save();
    context.strokeStyle = '#78ddffdd';
    context.fillStyle = '#7adfff20';
    context.lineWidth = 4;
    context.shadowColor = '#65d8ff';
    context.shadowBlur = 18;
    context.beginPath();
    context.ellipse(fighter.x, fighter.y, 44, 53, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.restore();
  }

  function drawOvershield(context, fighter) {
    context.save();
    context.globalAlpha = Math.min(
      ITEMS.overshieldMaxOpacity,
      fighter.overshield / ITEMS.overshieldAmount * ITEMS.overshieldMaxOpacity,
    );
    context.strokeStyle = '#ffda70';
    context.fillStyle = '#ffe89a18';
    context.lineWidth = 3;
    context.shadowColor = '#ffcf55';
    context.shadowBlur = 20;
    context.beginPath();
    context.ellipse(fighter.x, fighter.y, 47, 56, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.restore();
  }

  function drawThirdJumpAura(context, fighter) {
    const pulse = performance.now();
    context.save();
    context.strokeStyle = '#ffe37b';
    context.shadowColor = '#ffcf55';
    context.shadowBlur = 18;
    context.lineWidth = 3;
    context.beginPath();
    context.ellipse(
      fighter.x,
      fighter.y,
      43 + Math.sin(pulse / 45) * 5,
      50 + Math.sin(pulse / 50) * 5,
      fighter.jumpPose * 0.05,
      0,
      Math.PI * 2,
    );
    context.stroke();
    context.restore();
  }

  function drawHitFlash(context, fighter) {
    context.save();
    context.globalAlpha = Math.min(0.75, fighter.flash / 14);
    context.fillStyle = '#fff5c7';
    context.beginPath();
    context.ellipse(fighter.x, fighter.y, 43, 48, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawFighterArtwork(context, fighter, duck, pose) {
    const spriteKey = duck && getSpriteKey(duck.id, fighter.hatId || '');
    let spriteData = spriteKey && spriteCache.get(spriteKey);
    if (duck && !spriteData) {
      getDuckGraphic(duck, fighter.hatId || '');
      spriteData = spriteCache.get(spriteKey);
    }
    if (!spriteData) {
      drawFallbackDuck(context, fighter, pose);
      return;
    }

    // Reuse decoded sprite images; rebuilding an Image from its data URL every frame is costly.
    if (!renderImages.has(spriteKey)) {
      const image = new Image();
      image.src = spriteData;
      renderImages.set(spriteKey, image);
    }
    const image = renderImages.get(spriteKey);
    if (!image.complete) return;

    if (fighter.jumpStyle >= 2 && fighter.jumpPose > 0) {
      drawJumpTrails(context, fighter, pose, image, !!fighter.hatId);
    }
    drawEquippedBackpack(context, fighter, pose);
    drawDuckSprite(context, fighter, pose, image, !!fighter.hatId);
    drawEquippedWeapon(context, fighter, pose);
  }

  function drawEquippedBackpack(context, fighter, pose) {
    const backpack = accessoryImages.get(`backpack:${fighter.hatId}`);
    if (!backpack?.complete) return;
    const bounds = getVisibleBounds(backpack, `backpack:${fighter.hatId}`);
    const scale = Math.min(58 / bounds.width, 66 / bounds.height);
    context.save();
    context.translate(fighter.x + pose.lunge * fighter.facing, fighter.y + pose.bob);
    context.scale(fighter.facing, 1);
    context.rotate(pose.tilt);
    context.scale(pose.scaleX, pose.scaleY);
    context.drawImage(backpack, bounds.left, bounds.top, bounds.width, bounds.height,
      -30 - bounds.width * scale / 2, 11 - bounds.height * scale / 2,
      bounds.width * scale, bounds.height * scale);
    context.restore();
  }

  function drawEquippedWeapon(context, fighter, pose) {
    if (!fighter.hatId) return;
    const accessory = accessories.find((candidate) => candidate.id === fighter.hatId);
    if (!accessory || (!fighter.attackType && accessory.moveSetId !== 'leia')) return;
    const weapon = accessory && accessoryImages.get(`weapon:${accessory.id}`);
    if (!weapon?.complete) return;
    const bounds = getVisibleBounds(weapon, `weapon:${accessory.id}`);
    const scale = Math.min(108 / bounds.width, 138 / bounds.height) * accessory.weaponScale;
    const width = bounds.width * scale;
    const height = bounds.height * scale;
    context.save();
    context.translate(
      fighter.x + pose.lunge * fighter.facing + accessory.weaponPivotX,
      fighter.y + pose.bob + accessory.weaponPivotY,
    );
    context.scale(fighter.facing, 1);
    const progress = fighter.attackDuration ? 1 - fighter.attackTimer / fighter.attackDuration : 0.5;
    const swingDirection = fighter.attackType.includes('up') ? -1 : fighter.attackType.includes('down') ? 1 : 0;
    const weaponAngle = fighter.attackType
      ? pose.tilt + swingDirection + (progress - 0.5) * accessory.weaponSwingAngle
      : 0;
    context.rotate(weaponAngle);
    context.scale(pose.scaleX, pose.scaleY);
    context.translate(accessory.weaponOffsetX - accessory.weaponPivotX, accessory.weaponOffsetY - accessory.weaponPivotY);
    if (accessory.weaponFlipX) context.scale(-1, 1);
    context.drawImage(weapon, bounds.left, bounds.top, bounds.width, bounds.height, -width / 2, -height / 2, width, height);
    context.restore();
  }

  function drawJumpTrails(context, fighter, pose, image, hasHat) {
    const trailCount = fighter.jumpStyle === 3 ? 3 : 1;
    for (let trailIndex = trailCount; trailIndex > 0; trailIndex--) {
      context.save();
      context.globalAlpha = 0.11 * trailIndex;
      context.translate(
        fighter.x + pose.lunge * fighter.facing - fighter.facing * fighter.vx * trailIndex * 2,
        fighter.y + pose.bob + trailIndex * 8,
      );
      context.scale(fighter.facing, 1);
      context.rotate(pose.tilt - trailIndex * 0.12);
      context.scale(pose.scaleX, pose.scaleY);
      drawDuckImage(context, image, hasHat);
      context.restore();
    }
  }

  function drawDuckSprite(context, fighter, pose, image, hasHat) {
    context.save();
    context.translate(fighter.x + pose.lunge * fighter.facing, fighter.y + pose.bob);
    // Mirroring the sprite also mirrors the swing pose to match the fighter's facing.
    context.scale(fighter.facing, 1);
    context.rotate(pose.tilt);
    context.scale(pose.scaleX, pose.scaleY);
    drawDuckImage(context, image, hasHat);
    context.restore();
  }

  function drawDuckImage(context, image, hasHat) {
    const hatScale = (SPRITE_SHEET.canvasHeight + 92) / SPRITE_SHEET.canvasHeight;
    const hatDisplayHeight = 86 * hatScale;
    const hatTopOffset = 92 * hatDisplayHeight / (SPRITE_SHEET.canvasHeight + 92);
    const hatWidthScale = (SPRITE_SHEET.canvasWidth + 60) / SPRITE_SHEET.canvasWidth;
    context.drawImage(image, hasHat ? -57.5 : -46, hasHat ? -47 - hatTopOffset : -47,
      hasHat ? 92 * hatWidthScale : 92, hasHat ? hatDisplayHeight : 86);
  }

  function drawFallbackDuck(context, fighter, pose) {
    context.fillStyle = fighter.color;
    context.beginPath();
    context.ellipse(
      fighter.x + pose.lunge * fighter.facing,
      fighter.y,
      27 * pose.scaleX,
      30 * pose.scaleY,
      pose.tilt,
      0,
      Math.PI * 2,
    );
    context.fill();
  }

  function drawAttackArc(context, fighter, progress, lunge) {
    if (fighter.hatId) return;
    const hasSwing = fighter.attackType.startsWith('jab')
      || fighter.attackType.startsWith('smash')
      || fighter.attackType === 'sword-swing'
      || fighter.attackType === 'special';
    if (!fighter.attackType || fighter.attackWarmup > 0 || progress <= 0.12 || progress >= 0.88 || !hasSwing) return;

    const sweep = (progress - 0.12) / 0.76;
    const arcCenterAngle = fighter.attackType.includes('up')
      ? -Math.PI / 2
      : fighter.attackType.includes('down')
        ? Math.PI / 2
        : 0;
    const isSpecial = fighter.attackType === 'special';
    const isSword = fighter.attackType === 'sword-swing';
    context.save();
    context.translate(fighter.x + fighter.facing * (24 + lunge), fighter.y - 8);
    context.scale(fighter.facing, 1);
    context.globalAlpha = Math.sin(sweep * Math.PI) * 0.9;
    context.lineCap = 'round';
    context.strokeStyle = isSword ? '#baf6ff' : isSpecial ? '#ffe47b' : '#effaff';
    context.shadowColor = isSword ? '#43c8ff' : isSpecial ? '#ffae32' : '#77ddff';
    context.shadowBlur = isSword ? 28 : isSpecial ? 24 : 17;
    context.lineWidth = fighter.attackType.startsWith('smash') || isSword ? 11 : 6;

    const arcStart = arcCenterAngle - 0.9 + sweep * 1.8;
    context.beginPath();
    context.arc(0, 0, 57, arcStart, arcStart + 0.9);
    context.stroke();
    context.globalAlpha *= 0.55;
    context.strokeStyle = '#fff';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, 69, arcStart + 0.12, arcStart + 0.8);
    context.stroke();
    context.restore();
  }

  function drawSmashWindup(context, fighter) {
    if (!fighter.attackType.startsWith('smash') || fighter.attackWarmup <= 0) return;
    context.save();
    context.strokeStyle = '#fff0bdaa';
    context.lineWidth = 3;
    context.setLineDash([5, 6]);
    context.beginPath();
    context.arc(fighter.x + fighter.facing * 20, fighter.y - 4, 48, -0.8, 0.8);
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  function drawFighterLabel(context, fighter) {
    const labelY = fighter.y - (fighter.hatId ? 91 : 57);
    context.fillStyle = '#f4f6ed';
    context.font = '900 13px system-ui,sans-serif';
    context.lineWidth = 3;
    context.strokeStyle = '#13212c';
    context.strokeText(fighter.name, fighter.x, labelY);
    context.fillText(fighter.name, fighter.x, labelY);
    context.fillStyle = fighter.color;
    context.beginPath();
    context.arc(fighter.x, labelY - 16, 11, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#fff';
    context.font = '900 11px system-ui,sans-serif';
    context.fillText(`P${fighter.slot}`, fighter.x, labelY - 12);
    if (fighter.weapon?.ammo > 0) drawWeaponIcon(context, fighter);
  }

  function drawWeaponIcon(context, fighter) {
    const iconX = fighter.x + 38;
    const iconY = fighter.y + 55;
    context.fillStyle = '#101a24dd';
    context.beginPath();
    context.arc(iconX, iconY, 14, 0, Math.PI * 2);
    context.fill();
    drawItemIcon(context, fighter.weapon.type, iconX, iconY, 0.58);
    if (fighter.weapon.ammo > 1) {
      context.fillStyle = '#fff';
      context.font = '900 10px system-ui,sans-serif';
      context.textAlign = 'center';
      context.fillText(String(fighter.weapon.ammo), iconX + 12, iconY + 13);
    }
  }

  function drawParticles(context, particles = []) {
    for (const particle of particles) {
      const lifeRatio = particle.life / particle.max;
      context.globalAlpha = Math.max(0, lifeRatio);
      context.fillStyle = particle.color;
      context.shadowColor = particle.color;
      context.shadowBlur = 10;
      context.beginPath();
      if (particle.ring) {
        const expansion = Math.max(2, particle.size * (1 - lifeRatio));
        context.strokeStyle = particle.color;
        context.lineWidth = VFX.impactRingWidth * lifeRatio;
        context.arc(particle.x, particle.y, expansion, 0, Math.PI * 2);
        context.stroke();
        continue;
      }
      context.arc(particle.x, particle.y, particle.size * Math.max(0.25, lifeRatio), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    context.shadowBlur = 0;
  }

  function drawFinalSmash(context, cinematic, fighters, stage) {
    if (!cinematic) return;
    const owner = fighters.find((fighter) => fighter.id === cinematic.ownerId);
    if (!owner) return;
    if (cinematic.timer < 112) drawFinalSmashCharge(context, owner, cinematic.timer, stage);
    else drawFinalSmashImpact(context, cinematic, owner, stage);
  }

  function drawFinalSmashCharge(context, owner, timer, stage) {
    const charge = Math.min(1, timer / 112);
    const screenDarkness = 0.28 + charge * 0.27;
    context.save();
    context.fillStyle = `rgba(5,7,20,${screenDarkness})`;
    context.fillRect(0, 0, stage.width, ARENA.height);
    const aura = context.createRadialGradient(owner.x, owner.y, 10, owner.x, owner.y, stage.width * 0.68);
    aura.addColorStop(0, 'rgba(255,226,117,0.08)');
    aura.addColorStop(0.18, 'rgba(182,93,255,0.13)');
    aura.addColorStop(1, 'rgba(4,5,18,0.65)');
    context.fillStyle = aura;
    context.fillRect(0, 0, stage.width, ARENA.height);
    context.restore();
    drawFinalSmashEnergy(context, owner, timer, charge);
  }

  function drawFinalSmashEnergy(context, owner, timer, charge) {
    context.save();
    context.globalAlpha = 0.45 + charge * 0.55;
    context.translate(owner.x, owner.y);
    context.rotate(timer * 0.075);
    context.shadowColor = '#ffe780';
    context.shadowBlur = 24;
    for (let ringIndex = 0; ringIndex < VFX.finalSmashChargeRings; ringIndex += 1) {
      const radius = VFX.finalSmashChargeRadius + ringIndex * 17 + Math.sin(timer * 0.16 + ringIndex) * 6;
      context.strokeStyle = ringIndex % 2 ? '#c988ff' : '#fff1a4';
      context.lineWidth = ringIndex === 0 ? 3 : 1.5;
      context.setLineDash(ringIndex === 1 ? [8, 10] : [2, 7]);
      context.beginPath();
      context.ellipse(0, 0, radius, radius * 0.34, ringIndex * 0.7, 0, Math.PI * 2);
      context.stroke();
    }
    context.setLineDash([]);
    drawUltimateChargeSparks(context, timer);
    context.restore();
  }

  function drawUltimateChargeSparks(context, timer) {
    for (let sparkIndex = 0; sparkIndex < 12; sparkIndex += 1) {
      const angle = timer * 0.14 + sparkIndex * Math.PI / 6;
      const radius = 32 + (sparkIndex % 4) * 15 + Math.sin(timer * 0.22 + sparkIndex) * 5;
      context.fillStyle = sparkIndex % 3 ? '#fff4bd' : '#8feaff';
      context.beginPath();
      context.arc(Math.cos(angle) * radius, Math.sin(angle) * radius, 2 + (sparkIndex % 3), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawFinalSmashImpact(context, cinematic, owner, stage) {
    const impactFrame = cinematic.timer - 112;
    const blastX = cinematic.impactX;
    const blastY = cinematic.impactY;
    const direction = cinematic.facing || 1;
    const beamAlpha = Math.max(0, 1 - Math.max(0, impactFrame - 12) / 38);
    drawFinalSmashBeam(context, owner, cinematic.impactX, direction, beamAlpha, impactFrame);
    drawFinalSmashExplosion(context, blastX, blastY, impactFrame);
    if (impactFrame < 14) {
      context.save();
      context.globalAlpha = VFX.finalSmashScreenFlash * (1 - impactFrame / 14);
      context.fillStyle = '#fff9dc';
      context.fillRect(0, 0, stage.width, ARENA.height);
      context.restore();
    }
    drawFinalSmashAftershock(context, blastX, blastY, impactFrame);
  }

  function drawFinalSmashBeam(context, owner, impactX, direction, alpha, impactFrame) {
    if (alpha <= 0) return;
    const beamStartX = owner.x + direction * 24;
    const beamEndX = impactX;
    const beamY = owner.y - 10;
    const beamGradient = context.createLinearGradient(beamStartX, beamY, beamEndX, beamY);
    beamGradient.addColorStop(0, '#ffffff');
    beamGradient.addColorStop(0.16, '#fff6ad');
    beamGradient.addColorStop(0.52, '#fff');
    beamGradient.addColorStop(1, '#ff704500');
    context.save();
    context.globalAlpha = alpha;
    context.lineCap = 'round';
    context.strokeStyle = beamGradient;
    context.shadowColor = '#fff1a0';
    context.shadowBlur = 34;
    context.lineWidth = VFX.finalSmashBeamWidth;
    context.beginPath();
    context.moveTo(beamStartX, beamY);
    context.lineTo(beamEndX, beamY);
    context.stroke();
    context.shadowBlur = 0;
    context.strokeStyle = '#fff';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(beamStartX, beamY);
    context.lineTo(beamEndX, beamY);
    context.stroke();
    drawBeamEnergyStreaks(context, beamStartX, beamEndX, beamY, impactFrame);
    context.restore();
  }

  function drawBeamEnergyStreaks(context, startX, endX, beamY, impactFrame) {
    context.lineWidth = 2;
    context.strokeStyle = '#b8f7ff';
    for (let streakIndex = 0; streakIndex < 5; streakIndex += 1) {
      const progress = (impactFrame * 0.11 + streakIndex * 0.21) % 1;
      const x = startX + (endX - startX) * progress;
      context.beginPath();
      context.moveTo(x, beamY - 17 - streakIndex * 2);
      context.lineTo(x + Math.sign(endX - startX) * 24, beamY + 17 + streakIndex * 2);
      context.stroke();
    }
  }

  function drawFinalSmashExplosion(context, centerX, centerY, impactFrame) {
    const growth = Math.min(1, impactFrame / 22);
    const radius = VFX.finalSmashBlastRadius * growth;
    const fade = impactFrame < 26 ? 1 : Math.max(0, 1 - (impactFrame - 26) / 22);
    if (radius <= 0 || fade <= 0) return;
    context.save();
    context.globalAlpha = fade;
    context.shadowColor = '#ffb53f';
    context.shadowBlur = 45;
    const blast = context.createRadialGradient(centerX, centerY, 2, centerX, centerY, radius);
    blast.addColorStop(0, '#fff');
    blast.addColorStop(0.16, '#fff5bd');
    blast.addColorStop(0.38, '#ffc345');
    blast.addColorStop(0.68, '#ff583dcc');
    blast.addColorStop(1, '#ed245100');
    context.fillStyle = blast;
    context.beginPath();
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
    context.fill();
    drawUltimateBurstRays(context, centerX, centerY, radius, impactFrame);
    context.restore();
  }

  function drawUltimateBurstRays(context, centerX, centerY, radius, impactFrame) {
    context.lineCap = 'round';
    context.lineWidth = 3;
    context.strokeStyle = '#fff7cb';
    for (let rayIndex = 0; rayIndex < VFX.finalSmashBurstRays; rayIndex += 1) {
      const angle = rayIndex * Math.PI * 2 / VFX.finalSmashBurstRays + impactFrame * 0.012;
      const innerRadius = radius * (0.55 + rayIndex % 3 * 0.08);
      context.beginPath();
      context.moveTo(centerX + Math.cos(angle) * innerRadius, centerY + Math.sin(angle) * innerRadius);
      context.lineTo(centerX + Math.cos(angle) * (radius + 18), centerY + Math.sin(angle) * (radius + 18));
      context.stroke();
    }
  }

  function drawFinalSmashAftershock(context, centerX, centerY, impactFrame) {
    if (impactFrame < 8) return;
    const progress = Math.min(1, (impactFrame - 8) / 48);
    context.save();
    context.globalAlpha = (1 - progress) * 0.82;
    context.strokeStyle = '#fff4bf';
    context.shadowColor = '#ff9f42';
    context.shadowBlur = 20;
    context.lineWidth = 8 * (1 - progress) + 2;
    context.beginPath();
    context.arc(centerX, centerY, progress * VFX.finalSmashShockwaveRadius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  return drawBattle;
}
