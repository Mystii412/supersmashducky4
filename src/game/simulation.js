// Authoritative game rules and frame-by-frame state updates: fighter movement,
// attacks, damage and knockback, platforms and ledges, Smash Ball effects,
// respawns, and match outcomes. It updates runtime data without drawing UI.
import { BATTLE_RULES, CHARGED_ATTACK, COLORS, COMBAT, DEFAULT_MOVESET, GUARD, ITEMS, KO_EFFECT, LEDGE, MATCH_OPTIONS, PHYSICS, PLATFORM_DROP, SPAWN_PLATFORM, TIMING, VFX, WEAPON_MOVESETS, getStageLayout } from '../config.js';

export function createGameSimulation(runtime, emptyInput) {
const chargedAttackPowers = new Map();
function createFighter(player, index, playerCount, stageLayout, options) {
  const duck = runtime.ducks.find((candidate) => candidate.id === player.duckId);
  const spawnSpan = Math.min(stageLayout.width * 0.6, stageLayout.spawnSpacing || SPAWN_PLATFORM.spawnSpacing);
  const spawnX = stageLayout.width / 2 - spawnSpan / 2 + index * spawnSpan / Math.max(1, playerCount - 1);
  return {
    id: player.id,
    slot: player.slot,
    spawnX,
    name: player.name,
    duckId: player.duckId,
    hatId: player.hatId || '',
    color: player.color,
    x: spawnX,
    y: SPAWN_PLATFORM.startY - 38,
    vx: 0,
    vy: 0,
    damage: 0,
    stocks: options.startingStocks,
    maxStocks: options.startingStocks,
    chargeFrames: 0,
    chargedDashTimer: 0,
    debuffTimer: 0,
    damageOutputScale: 1,
    knockbackOutputScale: 1,
    guard: GUARD.maximum,
    overshield: 0,
    overshieldDelay: 0,
    facing: index % 2 ? -1 : 1,
    grounded: true,
    groundedPlatformY: null,
    dropThroughPlatformY: null,
    dropThroughTimer: 0,
    downHeld: false,
    attackCooldown: 0,
    respawn: 0,
    spawnPlatformY: SPAWN_PLATFORM.startY,
    spawnPlatformTimer: SPAWN_PLATFORM.duration,
    invuln: SPAWN_PLATFORM.invulnerability,
    eliminated: false,
    ultimateReady: false,
    attackTimer: 0,
    attackDuration: 1,
    attackType: '',
    attackWarmup: 0,
    attackActiveTimer: 0,
    attackHitIds: [],
    attackHitSmashBall: false,
    attackProjectileFired: false,
    attackLungeApplied: false,
    weapon: null,
    weaponCooldown: 0,
    gustBoostTimer: 0,
    isaacSlowTimer: 0,
    ledgeGrabbed: false,
    ledgeSide: 0,
    ledgeHangTimer: 0,
    ledgeRegrabCooldown: 0,
    attackHeld: false,
    smashHeld: false,
    specialHeld: false,
    dropItemHeld: false,
    comboStep: 0,
    comboWindow: 0,
    walkPhase: 0,
    landSquash: 0,
    jumpCount: 0,
    jumpPose: 0,
    jumpStyle: 0,
    hitstun: 0,
    flash: 0,
    stats: {
      strength: normalizeFighterStat(duck?.stats.strength),
      health: normalizeFighterStat(duck?.stats.health),
    focus: normalizeFighterStat(duck?.stats.focus),
    },
    trainingDummy: !!player.trainingDummy,
    damageDealt: 0,
    damageTaken: 0,
    hitsLanded: 0,
    hitsTaken: 0,
    kos: 0,
    falls: 0,
  };
}
function normalizeFighterStat(value) {
  const statValue = Number(value);
  return Number.isFinite(statValue) ? Math.max(0, Math.min(100, statValue)) : 0;
}

function addDamage(fighter, amount) {
  const currentDamage = Number.isFinite(fighter.damage)
    ? Math.max(0, Math.min(COMBAT.maximumDamagePercent, fighter.damage))
    : 0;
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  fighter.damage = Math.min(COMBAT.maximumDamagePercent, currentDamage + safeAmount);
  return fighter.damage - currentDamage;
}

function addFiniteTotal(currentValue, amount) {
  const currentTotal = Number.isFinite(currentValue) ? Math.max(0, currentValue) : 0;
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return Math.min(Number.MAX_SAFE_INTEGER, currentTotal + safeAmount);
}

function absorbOvershield(fighter, damage) {
  const absorbedDamage = Math.min(fighter.overshield || 0, damage);
  fighter.overshield = Math.max(0, (fighter.overshield || 0) - absorbedDamage);
  return damage - absorbedDamage;
}

function isProtectedByGrinchTree(fighter) {
  return runtime.game.treeZones?.some((tree) => tree.ownerId === fighter.id
    && Math.hypot(fighter.x - tree.x, fighter.y - tree.y) <= tree.radius) || false;
}

function createMatch(activePlayers, stageId, rulesMode = 'stock', options = {}) {
  const stageLayout = getStageLayout(stageId);
  const startingStocks = MATCH_OPTIONS.stockCounts.includes(options.startingStocks)
    ? options.startingStocks
    : BATTLE_RULES.startingStocks;
  const itemFrequency = options.itemFrequency || 'normal';
  const inputs = Object.fromEntries(activePlayers.map((player) => [player.id, emptyInput()]));
  return {
    active: true,
    stageId,
    rulesMode,
    timeRemaining: rulesMode === 'timed' ? BATTLE_RULES.timedDuration : null,
    stageLayout,
    entities: activePlayers.map((player, index) => createFighter(player, index, activePlayers.length, stageLayout, { startingStocks })),
    treeZones: [],
    training: !!options.training,
    matchOptions: {
      startingStocks,
      itemFrequency,
      itemSpawnDelay: MATCH_OPTIONS.itemDelays[itemFrequency] ?? ITEMS.spawnDelay,
    },
    hazardTimer: MATCH_OPTIONS.hazardCycle,
    hazard: null,
    inputs,
    projectiles: [],
    items: [],
    itemSpawnIn: MATCH_OPTIONS.itemDelays[itemFrequency] ?? ITEMS.spawnDelay,
    elapsedTime: 0,
    koEffects: [],
    smashBall: null,
    smashSpawnIn: 900,
    cinematic: null,
    winnerId: null,
    finished: false,
    particles: [],
    shake: 0,
  };
}

function removeDisconnectedFighter(playerId) {
  const fighter = runtime.game.entities.find((candidate) => candidate.id === playerId);
  if (fighter) {
    fighter.stocks = 0;
    fighter.eliminated = true;
  }
  runtime.game.inputs[playerId] = emptyInput();
}

function spawnParticles(x,y,color,count=9) {
    for(let i=0;i<count;i++) {
      const angle=Math.random()*Math.PI*2,speed=1+Math.random()*5;runtime.game.particles.push( {
        x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-1,life:24+Math.random()*16,max:40,color,size:2+Math.random()*4
      })
    }
}

function spawnRingEffect(x, y, color, size, lifetime) {
  runtime.game.particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    life: lifetime,
    max: lifetime,
    color,
    size,
    ring: true,
  });
}
  
function applyHit(attacker,target,power,special=false,vertical='',sourceY=attacker.y,strengthScale=special?COMBAT.specialStrengthDamageScale:COMBAT.normalStrengthDamageScale) {
  if (target.ledgeGrabbed && Number.isFinite(sourceY) && sourceY < target.y) return;
  const resistance = 1 - Math.min(0.42, target.stats.health * 0.03);
  if (target.guarding && target.guard > 0) {
    applyGuardHit(attacker, target, special);
    return;
  }

  const safePower = Number.isFinite(power) ? Math.max(0, power) : 0;
  const strength = normalizeFighterStat(attacker.stats.strength);
  const damageScale = (attacker.damageOutputScale || 1)
    * (isProtectedByGrinchTree(target) ? CHARGED_ATTACK.treeDamageScale : 1);
  const damage = (safePower + strength * strengthScale) * damageScale;
  const damageAfterOvershield = absorbOvershield(target, damage);
  const healthDamage = addDamage(target, damageAfterOvershield);
  target.damageTaken = addFiniteTotal(target.damageTaken, healthDamage);
  attacker.damageDealt = addFiniteTotal(attacker.damageDealt, healthDamage);
  attacker.hitsLanded = (attacker.hitsLanded || 0) + 1;
  target.hitsTaken = (target.hitsTaken || 0) + 1;
  target.lastAttackerId = attacker.id;
  target.lastHitAt = runtime.game.elapsedTime;
  runtime.pendingGameEvents.push({ type: 'hit' });
  if (runtime.game.rulesMode === 'stamina' && target.damage >= BATTLE_RULES.staminaHealth) {
    target.damage = BATTLE_RULES.staminaHealth;
    target.stocks = 0;
    target.eliminated = true;
    target.respawn = 0;
    target.weapon = null;
    attacker.kos += 1;
    runtime.pendingGameEvents.push({ type: 'ko', fighterId: target.id, playerName: target.name });
  }
  const knockback = Math.min(COMBAT.maxKnockback, COMBAT.baseKnockback
    + damage * COMBAT.attackDamageKnockback
    + target.damage * COMBAT.damagePercentKnockback)
    * (attacker.knockbackOutputScale || 1)
    * (isProtectedByGrinchTree(target) ? CHARGED_ATTACK.treeKnockbackScale : 1);

  target.vx = (vertical ? attacker.facing * 2 : attacker.facing * knockback) * resistance;
  target.vy = getHitLaunchVelocity(vertical, knockback) * resistance;
  target.grounded = false;
  target.groundedPlatformY = null;
  target.hitstun = 14 + Math.min(30, target.damage * 0.22);
  target.invuln = 20;
  target.flash = 14;
  if (target.ledgeGrabbed) releaseFighterFromLedge(target);
  const impactIntensity = Math.min(1, damage / 20);
  spawnParticles(target.x, target.y, special ? '#ffcf5d' : '#fff3c4', Math.round(16 + impactIntensity * 18));
  const ringScale = special ? VFX.impactRingSpecialScale : 1;
  spawnRingEffect(target.x, target.y, special ? '#ffcf5d' : '#fff3c4', VFX.impactRingSize * ringScale, VFX.impactRingLifetime);
  runtime.game.shake = Math.max(runtime.game.shake, (special ? 13 : 7) + impactIntensity * 7);
}

function getHitLaunchVelocity(vertical, knockback) {
  if (vertical === 'up') {
    return -10 - Math.min(
      COMBAT.maxUpwardLaunchBonus,
      knockback * COMBAT.upwardLaunchScale,
    );
  }
  if (vertical === 'down') {
    return 5 + Math.min(
      COMBAT.maxDownwardLaunchBonus,
      knockback * COMBAT.downwardLaunchScale,
    );
  }
  return -4 - Math.min(COMBAT.maxHorizontalLaunchBonus, knockback * COMBAT.horizontalLaunchScale);
}

function applyGuardHit(attacker, target, special) {
  target.guard = Math.max(0, target.guard - (special ? GUARD.specialHitDrain : GUARD.normalHitDrain));
  target.vx = attacker.facing * (special ? 2.5 : 1.2);
  target.vy = special ? -2 : 0;
  target.flash = 5;
  spawnParticles(target.x, target.y, '#9be9ff', VFX.guardBlockParticles);
  spawnRingEffect(target.x, target.y, '#9be9ff', VFX.impactRingSize * VFX.guardBlockRingScale, VFX.impactRingLifetime);
  runtime.game.shake = Math.max(runtime.game.shake, VFX.guardBlockShake);
  if (target.guard !== 0) return;

  target.guarding = false;
  target.hitstun = GUARD.comboBreakHitstun;
  runtime.game.shake = 9;
  if (!target.ledgeGrabbed) return;
  releaseFighterFromLedge(target);
  target.vx = attacker.facing * 3.2;
  target.vy = -2;
}
  
function hitSmashBall(attacker,type,range) {
    const ball=runtime.game.smashBall;if(!ball||attacker.ultimateReady||attacker.attackHitSmashBall)return false;const dx=ball.x-attacker.x,dy=ball.y-attacker.y,vertical=type.includes('up')?'up':type.includes('down')?'down':'';const hit=type==='projectile'?Math.abs(dx)<range+ball.radius&&Math.abs(dy)<range+ball.radius:vertical==='up'?Math.abs(dx)<range&&dy>-145&&dy<50:vertical==='down'?Math.abs(dx)<range&&dy>-35&&dy<115:dx*attacker.facing>0&&Math.abs(dx)<range&&Math.abs(dy)<80;if(!hit)return false;attacker.attackHitSmashBall=true;ball.hp--;spawnParticles(ball.x,ball.y,ball.color,11);runtime.game.shake=Math.max(runtime.game.shake,4);if(ball.hp<=0) {
      runtime.game.smashBall=null;runtime.game.smashSpawnIn=720;attacker.ultimateReady=true;runtime.pendingGameEvents.push({ type: 'smash-ball-claimed', playerName: attacker.name })
    }
    return true
  }
  
function hitWithMove(attacker,type,power,range) {
  const attackRange = range;
  const vertical = type.includes('up') ? 'up' : type.includes('down') ? 'down' : '';
  hitSmashBall(attacker, type, attackRange);

  for (const target of runtime.game.entities) {
    if (target.id === attacker.id || attacker.attackHitIds.includes(target.id)) continue;
    if (target.eliminated || target.respawn > 0 || target.invuln > 0) continue;
    if (!isTargetInsideAttack(attacker, target, vertical, attackRange)) continue;

    attacker.attackHitIds.push(target.id);
    applyHit(attacker, target, power, false, vertical);
    if (attacker.attackType === 'charged-klin') weakenFighter(target);
  }
}

function weakenFighter(fighter) {
  fighter.debuffTimer = CHARGED_ATTACK.klinDebuffDuration;
  fighter.damageOutputScale = CHARGED_ATTACK.klinDamageScale;
  fighter.knockbackOutputScale = CHARGED_ATTACK.klinKnockbackScale;
  spawnParticles(fighter.x, fighter.y - 30, '#d5d0c9', 12);
}

function triggerLuffySlam(fighter) {
  if (fighter.attackType !== 'luffy-slam' || fighter.luffySlamTriggered) return;
  fighter.luffySlamTriggered = true;
  for (const direction of [-1, 1]) {
    runtime.game.projectiles.push({
      ownerId: fighter.id, weaponId: 'straw-hat', showWeaponSprite: false,
      kind: 'luffy-shockwave', x: fighter.x + direction * 12, y: fighter.y + 25,
      vx: direction * CHARGED_ATTACK.luffyWaveSpeed, vy: 0,
      life: CHARGED_ATTACK.luffyWaveLife, radius: CHARGED_ATTACK.luffyWaveRadius,
      color: '#ffd16a', power: CHARGED_ATTACK.luffyWaveDamage, special: false,
    });
  }
  runtime.game.shake = Math.max(runtime.game.shake, 6);
}

function isTargetInsideAttack(attacker, target, vertical, range) {
  // Center the collision area on the visible swing instead of the duck's center.
  const attackOriginX = attacker.x + (vertical ? 0 : attacker.facing * COMBAT.attackOriginOffset);
  const attackOriginY = attacker.y + COMBAT.attackOriginYOffset;
  const distanceX = target.x - attackOriginX;
  const distanceY = target.y - attackOriginY;
  if (attacker.attackType === 'air-neutral') {
    return Math.hypot(distanceX, distanceY) < range + COMBAT.targetHalfWidth;
  }
  const withinReach = Math.abs(distanceX) < range + COMBAT.targetHalfWidth;

  if (vertical === 'up') {
    return withinReach
      && distanceY > COMBAT.upHitTop - COMBAT.targetHalfHeight
      && distanceY < COMBAT.upHitBottom + COMBAT.targetHalfHeight;
  }
  if (vertical === 'down') {
    return withinReach
      && distanceY > COMBAT.downHitTop - COMBAT.targetHalfHeight
      && distanceY < COMBAT.downHitBottom + COMBAT.targetHalfHeight;
  }

  const distanceInFront = distanceX * attacker.facing;
  return distanceInFront > -COMBAT.attackOriginOffset - COMBAT.targetHalfWidth
    && distanceInFront < range + COMBAT.targetHalfWidth
    && Math.abs(distanceY) < COMBAT.jabHitHeight + COMBAT.targetHalfHeight;
}
  
function beginFinalSmash(fighter) {
    fighter.ultimateReady=false;fighter.attackType='final-smash';fighter.attackTimer=220;fighter.attackDuration=220;runtime.game.cinematic= {
      ownerId:fighter.id,timer:0,phase:'intro',hitDone:false,impactX:Math.max(20,Math.min(runtime.game.stageLayout.width-20,fighter.x+fighter.facing*900)),impactY:fighter.y-10,facing:fighter.facing
    };runtime.game.shake=5
  }
  
function updateCinematic(deltaTime) {
  const cutscene = runtime.game.cinematic;
  if (!cutscene) return;

  cutscene.timer += deltaTime;
  cutscene.phase = cutscene.timer < 26 ? 'intro' : cutscene.timer < 112 ? 'reveal' : cutscene.timer < 160 ? 'impact' : 'aftermath';
  const owner = runtime.game.entities.find((fighter) => fighter.id === cutscene.ownerId);
  if (cutscene.timer >= 112 && !cutscene.hitDone && owner) {
    cutscene.hitDone = true;
    cutscene.phase = 'impact';
    runtime.game.shake = 28;
    const originX = owner.x;
    const originY = owner.y - 10;
    const directionX = cutscene.facing * runtime.game.stageLayout.width;
    const beamLength = Math.abs(directionX);
    let closestHitDistance = Infinity;

    for (const target of runtime.game.entities) {
      if (target.id === owner.id || target.eliminated || target.respawn > 0 || target.invuln > 0) continue;
      const relativeX = target.x - originX;
      const relativeY = target.y - originY;
      const distanceAlongBeam = relativeX * cutscene.facing;
      const distanceFromBeam = Math.abs(relativeY);
      if (distanceAlongBeam < 0 || distanceAlongBeam > beamLength + 35 || distanceFromBeam > 82) continue;
      if (target.ledgeGrabbed && originY < target.y) continue;
      if (distanceAlongBeam < closestHitDistance) {
        closestHitDistance = distanceAlongBeam;
        cutscene.impactX = target.x;
        cutscene.impactY = target.y - 10;
      }

      const resistance = 1 - Math.min(0.35, normalizeFighterStat(target.stats.health) * 0.02);
      const treeDamageScale = isProtectedByGrinchTree(target) ? CHARGED_ATTACK.treeDamageScale : 1;
      const finalSmashDamage = (COMBAT.finalSmashDamage + Math.min(
        COMBAT.finalSmashMaximumStrengthBonus,
        normalizeFighterStat(owner.stats.strength) * COMBAT.finalSmashStrengthDamageScale,
      ))
        * (owner.damageOutputScale || 1) * treeDamageScale;
      const damageAfterOvershield = absorbOvershield(target, finalSmashDamage);
      const healthDamage = addDamage(target, damageAfterOvershield);
      target.damageTaken = addFiniteTotal(target.damageTaken, healthDamage);
      owner.damageDealt = addFiniteTotal(owner.damageDealt, healthDamage);
      target.lastAttackerId = owner.id;
      target.lastHitAt = runtime.game.elapsedTime;
      const ownerStrength = normalizeFighterStat(owner.stats.strength);
      const knockbackScale = (owner.knockbackOutputScale || 1)
        * (isProtectedByGrinchTree(target) ? CHARGED_ATTACK.treeKnockbackScale : 1);
      target.vx = cutscene.facing * (COMBAT.finalSmashKnockback + Math.min(
        COMBAT.finalSmashMaximumStrengthKnockbackBonus,
        ownerStrength * COMBAT.finalSmashStrengthKnockbackScale,
      )) * resistance
        * knockbackScale;
      target.vy = -3;
      target.hitstun = 100;
      target.invuln = 8;
      target.guard = 0;
      target.flash = 22;
      spawnParticles(target.x, target.y, '#fff1a3', 34);
    }

    for (let index = 0; index < 12; index++) {
      spawnParticles(originX + directionX * (index / 11), originY, '#fff1a3', 3);
    }
    runtime.game.particles.push({ x: cutscene.impactX, y: cutscene.impactY, vx: 0, vy: 0, life: 30, max: 30, color: '#ffffff', size: 34 });
    spawnParticles(originX, originY, '#fff1a3', 30);
  }

  if (cutscene.timer >= 220) {
    runtime.game.cinematic = null;
    if (owner) {
      owner.invuln = 100;
      owner.attackType = '';
      owner.attackTimer = 0;
    }
  }
  updateParticles(deltaTime);
  runtime.game.shake = Math.max(0, runtime.game.shake - 0.42);
}
function updateParticles(deltaTime) {
  for (const particle of runtime.game.particles) {
    particle.x += particle.vx;
    particle.y += particle.vy;
    if (!particle.ring) {
      particle.vy += 0.16;
      particle.vx *= 0.97;
    }
    particle.life -= deltaTime;
  }
  runtime.game.particles = runtime.game.particles.filter((particle) => particle.life > 0);
}

function updateKoEffects(deltaTime) {
  for (const effect of runtime.game.koEffects) effect.life -= deltaTime;
  runtime.game.koEffects = runtime.game.koEffects.filter((effect) => effect.life > 0);
}

function updateItems(deltaTime) {
  const game = runtime.game;
  const stage = game.stageLayout;
  if (game.matchOptions?.itemFrequency === 'off' || !Number.isFinite(game.matchOptions?.itemSpawnDelay)) return;
  game.itemSpawnIn -= deltaTime;
  if (game.itemSpawnIn <= 0 && game.items.length < ITEMS.maxActive) {
    const itemTypes = ['blaster', 'bomb', 'banana', 'sword', 'star', 'heart', 'shield', 'isaac', 'spring', 'gust'];
    const type = itemTypes[Math.floor(Math.random() * itemTypes.length)];
    game.items.push({ type, x: stage.width * (0.12 + Math.random() * 0.76), y: 105, vy: 0, life: ITEMS.lifetime });
    game.itemSpawnIn = game.matchOptions?.itemSpawnDelay ?? ITEMS.spawnDelay;
  }
  for (const item of [...game.items]) {
    item.ownerLock = Math.max(0, (item.ownerLock || 0) - deltaTime);
    item.vy = Math.min(5, item.vy + 0.14 * deltaTime);
    item.y = Math.min(stage.floorY - 26, item.y + item.vy * deltaTime);
    item.life -= deltaTime;
    const collector = game.entities.find((fighter) => !fighter.eliminated && fighter.respawn <= 0
      && (item.ownerLock <= 0 || fighter.id !== item.ownerId)
      && Math.hypot(fighter.x - item.x, fighter.y - item.y) < ITEMS.pickupRadius);
    if (collector) collectItem(collector, item);
  }
  game.items = game.items.filter((item) => item.life > 0);
}

function collectItem(fighter, item) {
  const itemIndex = runtime.game.items.indexOf(item);
  if (item.type === 'blaster') fighter.weapon = { type: 'blaster', ammo: item.ammo || ITEMS.gunAmmo };
  if (item.type === 'star') fighter.invuln = Math.max(fighter.invuln, ITEMS.starInvulnerability);
  if (['bomb', 'banana', 'sword', 'isaac', 'spring'].includes(item.type)) {
    const defaultAmmo = item.type === 'sword' ? ITEMS.swordDurability : 1;
    fighter.weapon = { type: item.type, ammo: item.ammo || defaultAmmo };
  }
  if (item.type === 'gust') fighter.gustBoostTimer = ITEMS.gustBoostDuration;
  if (item.type === 'heart') fighter.damage = Math.max(0, (Number.isFinite(fighter.damage) ? fighter.damage : 0) - ITEMS.heartHealing);
  if (item.type === 'shield') {
    fighter.overshield = Math.min(ITEMS.overshieldAmount, fighter.overshield + ITEMS.overshieldAmount);
    fighter.overshieldDelay = ITEMS.overshieldDelay;
  }
  const colors = {
    star: '#ffe65a',
    heart: '#ff6b87',
    shield: '#83dcff',
    banana: '#ffe45b',
    sword: '#b7f5ff',
    isaac: '#ef7946',
    spring: '#6be18b',
    gust: '#8de8ff',
  };
  spawnParticles(item.x, item.y, colors[item.type] || '#ff9a53', 15);
  if (itemIndex >= 0) runtime.game.items.splice(itemIndex, 1);
}

function dropHeldItem(fighter) {
  const weapon = fighter.weapon;
  if (!weapon) return;
  runtime.game.items.push({
    type: weapon.type,
    ammo: weapon.ammo,
    x: fighter.x + fighter.facing * ITEMS.dropForwardOffset,
    y: fighter.y,
    vy: 0,
    life: ITEMS.lifetime,
    ownerId: fighter.id,
    ownerLock: ITEMS.dropOwnerLock,
  });
  fighter.weapon = null;
  spawnParticles(fighter.x + fighter.facing * ITEMS.dropForwardOffset, fighter.y, '#ffe59c', 8);
}

function fireHeldItem(fighter) {
  const weapon = fighter.weapon;
  if (weapon.type === 'sword') {
    swingSword(fighter);
    return;
  }
  if (weapon.type === 'spring') {
    useSpring(fighter);
    consumeHeldItem(fighter, ITEMS.aimedItemCooldown);
    return;
  }
  const isBlaster = weapon.type === 'blaster';
  const isBomb = weapon.type === 'bomb';
  const kind = isBlaster ? 'bullet' : weapon.type;
  if (weapon.type === 'isaac') {
    throwIsaacTear(fighter);
    consumeHeldItem(fighter, ITEMS.aimedItemCooldown);
    return;
  }
  const projectile = {
    ownerId: fighter.id,
    kind,
    x: fighter.x + fighter.facing * (isBlaster ? 38 : 30),
    y: fighter.y - 10,
    vx: fighter.facing * (isBlaster ? ITEMS.bulletSpeed : isBomb ? 5 : 8),
    vy: isBomb ? -3 : isBlaster ? 0 : -1.5,
    life: isBlaster ? 58 : 100,
    radius: isBlaster ? 7 : isBomb ? 22 : 13,
    color: isBlaster ? '#ffe16a' : isBomb ? '#ff6948' : '#ffe45b',
    power: isBlaster ? ITEMS.gunDamage : isBomb ? ITEMS.bombDamage : ITEMS.bananaDamage,
  };
  runtime.game.projectiles.push(projectile);
  spawnParticles(projectile.x, projectile.y, projectile.color, isBlaster ? VFX.gunMuzzleParticles : isBomb ? 12 : 6);
  if (isBlaster) {
    spawnRingEffect(projectile.x, projectile.y, '#fff2a1', VFX.gunShotRingSize, VFX.gunShotRingLifetime);
    runtime.game.shake = Math.max(runtime.game.shake, VFX.gunShotShake);
    runtime.pendingGameEvents.push({ type: 'gunshot' });
  }
  weapon.ammo -= 1;
  fighter.weaponCooldown = isBlaster ? ITEMS.gunCooldown : 20;
  if (weapon.ammo <= 0) fighter.weapon = null;
}

function swingSword(fighter) {
  startAttack(fighter, 'sword-swing', 22, 3, ITEMS.swordCooldown);
  fighter.weaponCooldown = ITEMS.swordCooldown;
  fighter.weapon.ammo -= 1;
  if (fighter.weapon.ammo <= 0) fighter.weapon = null;
  runtime.game.shake = Math.max(runtime.game.shake, 3);
}

function throwIsaacTear(fighter) {
  runtime.game.projectiles.push({
    ownerId: fighter.id,
    kind: 'isaac-throwable',
    x: fighter.x + fighter.facing * 28,
    y: fighter.y - 8,
    vx: fighter.facing * ITEMS.isaacThrowSpeed,
    vy: ITEMS.isaacThrowVerticalSpeed,
    life: ITEMS.lifetime,
    radius: ITEMS.isaacThrowableRadius,
    color: '#ff7045',
    power: ITEMS.isaacTrapDamage,
  });
  spawnParticles(fighter.x + fighter.facing * 28, fighter.y - 8, '#ff9b6e', 12);
}

function useSpring(fighter) {
  fighter.vy = -ITEMS.springJumpVelocity;
  fighter.vx += fighter.facing * ITEMS.springForwardBoost;
  fighter.grounded = false;
  fighter.groundedPlatformY = null;
  fighter.jumpCount = Math.max(1, fighter.jumpCount);
  spawnParticles(fighter.x, fighter.y + 24, '#6be18b', 16);
}

function consumeHeldItem(fighter, cooldown) {
  fighter.weapon.ammo -= 1;
  if (fighter.weapon.ammo <= 0) fighter.weapon = null;
  fighter.weaponCooldown = cooldown;
}

function updateSmashBall(deltaTime) {
  if (runtime.game.smashBall) {
    const ball = runtime.game.smashBall;
    ball.phase += COMBAT.smashBallPhaseSpeed * deltaTime;
    ball.life -= deltaTime;
    ball.x = ball.baseX + Math.sin(ball.phase) * COMBAT.smashBallHorizontalRange;
    ball.y = ball.baseY + Math.sin(ball.phase * COMBAT.smashBallVerticalFrequency) * COMBAT.smashBallVerticalRange;
    if (ball.life <= 0) {
      runtime.game.smashBall = null;
      runtime.game.smashSpawnIn = 540;
    }
    return;
  }
  runtime.game.smashSpawnIn -= deltaTime;
  if (runtime.game.smashSpawnIn > 0) return;
  const baseX = runtime.game.stageLayout.width * (0.35 + Math.random() * 0.3);
  runtime.game.smashBall = { x: baseX, y: 210, baseX, baseY: 210, phase: 0, life: 600, hp: 6, maxHp: 6, radius: 24, color: '#ffd85b' };
  runtime.pendingGameEvents.push({ type: 'smash-ball-spawned' });
  spawnParticles(baseX, 210, '#ffd85b', 20);
}

function updateGameSimulation(deltaTime) {
  if (!runtime.isHost || !runtime.game.active || runtime.game.finished) return;
  runtime.game.elapsedTime += deltaTime;
  if (runtime.game.rulesMode === 'timed' && runtime.game.timeRemaining > 0) {
    runtime.game.timeRemaining = Math.max(0, runtime.game.timeRemaining - deltaTime);
  }
  if (runtime.game.cinematic) {
    updateCinematic(deltaTime);
    return;
  }
  if (!runtime.game.training) {
    updateStageHazard(deltaTime);
    updateSmashBall(deltaTime);
    updateItems(deltaTime);
  }
  for (const fighter of runtime.game.entities) updateFighter(fighter, deltaTime);
  updateTreeZones(deltaTime);
  updateProjectiles(deltaTime);
  updateParticles(deltaTime);
  updateKoEffects(deltaTime);
  runtime.game.shake = Math.max(0, runtime.game.shake - 0.55);
  checkForMatchWinner();
}
function updateFighter(fighter, deltaTime) {
  if (fighter.eliminated) return;
  if (fighter.trainingDummy) {
    updateFighterTimers(fighter, deltaTime);
    fighter.vx *= 0.9;
    advanceFighterPhysics(fighter, deltaTime);
    return;
  }
  if (fighter.respawn > 0) {
    updateFighterRespawn(fighter, deltaTime);
    return;
  }
  updateFighterTimers(fighter, deltaTime);
  const input = runtime.game.inputs[fighter.id] || emptyInput();
  updateFighterGuard(fighter, input, deltaTime);
  const pressed = getPressedAttackInputs(fighter, input);
  if (fighter.spawnPlatformTimer > 0) {
    updateFighterOnSpawnPlatform(fighter, input, deltaTime);
    return;
  }
  if (fighter.ledgeGrabbed) {
    updateFighterOnLedge(fighter, input, pressed);
    return;
  }
  updateFighterMovementInput(fighter, input, deltaTime);
  handleFighterAttacks(fighter, input, pressed, deltaTime);
  useFinalSmashInput(fighter, pressed.specialPressed);
  advanceFighterPhysics(fighter, deltaTime);
}
function updateFighterOnSpawnPlatform(fighter, input, deltaTime) {
  const jumpPressed = input.jump && !fighter.jumpHeld;
  const downPressed = input.down && !fighter.downHeld;
  fighter.jumpHeld = !!input.jump;
  fighter.downHeld = !!input.down;
  fighter.vx = 0;

  if (jumpPressed) {
    fighter.spawnPlatformTimer = 0;
    fighter.grounded = false;
    fighter.groundedPlatformY = null;
    fighter.jumpCount = 1;
    fighter.jumpStyle = 1;
    fighter.jumpPose = 18;
    fighter.vy = SPAWN_PLATFORM.jumpVelocity;
    return;
  }
  if (downPressed) {
    fighter.spawnPlatformTimer = 0;
    fighter.grounded = false;
    fighter.vy = PLATFORM_DROP.initialSpeed;
    return;
  }

  fighter.spawnPlatformTimer = Math.max(0, fighter.spawnPlatformTimer - deltaTime);
  fighter.spawnPlatformY += SPAWN_PLATFORM.fallSpeed * deltaTime;
  fighter.y = fighter.spawnPlatformY - 38;
  fighter.vy = 0;
  fighter.grounded = fighter.spawnPlatformTimer > 0;
}
function updateFighterRespawn(fighter, deltaTime) {
  fighter.respawn -= deltaTime;
  if (fighter.respawn > 0 || fighter.stocks <= 0) return;
  fighter.x = fighter.spawnX;
  fighter.spawnPlatformY = SPAWN_PLATFORM.startY;
  fighter.y = fighter.spawnPlatformY - 38;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.grounded = true;
  fighter.spawnPlatformTimer = SPAWN_PLATFORM.duration;
  fighter.groundedPlatformY = null;
  fighter.ledgeGrabbed = false;
  fighter.ledgeSide = 0;
  fighter.ledgeHangTimer = 0;
  fighter.damage = 0;
  fighter.chargeFrames = 0;
  fighter.chargedDashTimer = 0;
  fighter.debuffTimer = 0;
  fighter.damageOutputScale = 1;
  fighter.knockbackOutputScale = 1;
  fighter.guard = GUARD.maximum;
  fighter.overshield = 0;
  fighter.overshieldDelay = 0;
  fighter.jumpCount = 0;
  fighter.attackType = '';
  fighter.attackTimer = 0;
  fighter.attackWarmup = 0;
  fighter.attackActiveTimer = 0;
  fighter.invuln = SPAWN_PLATFORM.invulnerability;
  fighter.landSquash = 8;
  fighter.jumpHeld = !!runtime.game.inputs[fighter.id]?.jump;
  spawnParticles(fighter.x, fighter.y, fighter.color, 18);
}
function updateFighterTimers(fighter, deltaTime) {
  for (const timer of ['invuln', 'attackCooldown', 'specialCooldown', 'hitstun', 'flash', 'comboWindow', 'ledgeRegrabCooldown', 'ledgeHangTimer', 'weaponCooldown', 'dropThroughTimer', 'isaacSlowTimer']) {
    if (fighter[timer] > 0) fighter[timer] -= deltaTime;
  }
  fighter.gustBoostTimer = Math.max(0, fighter.gustBoostTimer - deltaTime);
  if (fighter.debuffTimer > 0) {
    fighter.debuffTimer = Math.max(0, fighter.debuffTimer - deltaTime);
    if (!fighter.debuffTimer) {
      fighter.damageOutputScale = 1;
      fighter.knockbackOutputScale = 1;
    }
  }
  if (fighter.overshieldDelay > 0) {
    fighter.overshieldDelay = Math.max(0, fighter.overshieldDelay - deltaTime);
  } else {
    fighter.overshield = Math.max(0, fighter.overshield
      - ITEMS.overshieldDecayPerSecond / TIMING.simulationFramesPerSecond * deltaTime);
  }
}
function updateFighterGuard(fighter, input, deltaTime) {
  const canRaiseGuard = input.shield
    && fighter.hitstun <= 0
    && (fighter.guarding || fighter.guard >= GUARD.minimumActivation);
  fighter.guarding = canRaiseGuard;
  if (canRaiseGuard) {
    fighter.guard = Math.max(0, fighter.guard - GUARD.drainPerFrame * deltaTime);
    if (fighter.guard <= 0) fighter.guarding = false;
  } else if (!input.shield || fighter.hitstun > 0) {
    const focusMultiplier = 1 + fighter.stats.focus / 100 * GUARD.focusRegenerationBonus;
    fighter.guard = Math.min(GUARD.maximum, fighter.guard + GUARD.regenerationPerFrame * focusMultiplier * deltaTime);
  }
}
function getPressedAttackInputs(fighter, input) {
  const pressed = {
    jabPressed: input.attack && !fighter.attackHeld,
    smashPressed: input.smash && !fighter.smashHeld,
    specialPressed: input.special && !fighter.specialHeld,
    specialReleased: !input.special && fighter.specialHeld,
    dropItemPressed: input.dropItem && !fighter.dropItemHeld,
  };
  fighter.attackHeld = !!input.attack;
  fighter.smashHeld = !!input.smash;
  fighter.specialHeld = !!input.special;
  fighter.dropItemHeld = !!input.dropItem;
  return pressed;
}
function updateFighterMovementInput(fighter, input, deltaTime) {
  if (fighter.hitstun > 0) {
    fighter.vx *= 0.985;
    return;
  }
  if (fighter.chargedDashTimer > 0) {
    fighter.chargedDashTimer = Math.max(0, fighter.chargedDashTimer - deltaTime);
    return;
  }
  const direction = Number(input.right) - Number(input.left);
  const gustSpeedBonus = fighter.gustBoostTimer > 0 ? ITEMS.gustSpeedBonus : 0;
  const slowMultiplier = fighter.isaacSlowTimer > 0 ? ITEMS.isaacSlowMultiplier : 1;
  const speed = (PHYSICS.baseRunSpeed + gustSpeedBonus) * slowMultiplier;
  const acceleration = fighter.grounded ? PHYSICS.groundAcceleration : PHYSICS.airAcceleration;
  if (direction !== 0) {
    fighter.vx += (direction * speed - fighter.vx) * acceleration * deltaTime;
  } else {
    const friction = fighter.grounded ? PHYSICS.groundFriction : PHYSICS.airFriction;
    fighter.vx *= Math.pow(friction, deltaTime);
  }
  if (input.left) fighter.facing = -1;
  if (input.right) fighter.facing = 1;
  const downPressed = input.down && !fighter.downHeld;
  fighter.downHeld = !!input.down;
  if (downPressed && fighter.groundedPlatformY !== null && !isOnSolidPlatform(fighter)) {
    dropFighterThroughPlatform(fighter);
  }
  const jumpPressed = input.jump && !fighter.jumpHeld;
  fighter.jumpHeld = !!input.jump;
  if (fighter.grounded) fighter.jumpCount = 0;
  if (jumpPressed && (fighter.grounded || fighter.jumpCount < PHYSICS.maxJumps)) performFighterJump(fighter);
  if (input.down && !fighter.grounded) fighter.vy += PHYSICS.fallControl * deltaTime;
}

function dropFighterThroughPlatform(fighter) {
  fighter.dropThroughPlatformY = fighter.groundedPlatformY;
  fighter.dropThroughTimer = PLATFORM_DROP.duration;
  fighter.groundedPlatformY = null;
  fighter.grounded = false;
  fighter.vy = Math.max(fighter.vy, PLATFORM_DROP.initialSpeed);
}
function isOnSolidPlatform(fighter) {
  return runtime.game.stageLayout.platforms.some((platform) => (
    platform.solid
    && platform.y === fighter.groundedPlatformY
    && fighter.x >= platform.x - 20
    && fighter.x <= platform.x + platform.w + 20
  ));
}
function performFighterJump(fighter) {
  fighter.jumpCount += 1;
  fighter.jumpStyle = fighter.jumpCount;
  fighter.jumpPose = fighter.jumpCount === 3 ? 28 : 18;
  fighter.vy = PHYSICS.jumpVelocities[fighter.jumpCount];
  fighter.grounded = false;
  fighter.groundedPlatformY = null;
  const duck = runtime.ducks.find((candidate) => candidate.id === fighter.duckId);
  const featherColor = COLORS[duck?.colors.head] || fighter.color;
  spawnParticles(fighter.x, fighter.y + 24, featherColor, fighter.jumpCount === 3 ? 22 : 12);
  if (fighter.jumpCount === 3) runtime.game.shake = Math.max(runtime.game.shake, 4);
}
function startAttack(fighter, attackType, duration, warmup, cooldown) {
  chargedAttackPowers.delete(fighter.id);
  fighter.attackType = attackType;
  fighter.attackTimer = duration;
  fighter.attackDuration = duration;
  fighter.attackWarmup = warmup;
  fighter.attackActiveTimer = 0;
  fighter.attackHitIds = [];
  fighter.attackHitSmashBall = false;
  fighter.attackProjectileFired = false;
  fighter.attackLungeApplied = false;
  fighter.attackCooldown = cooldown;
  runtime.pendingGameEvents.push({ type: 'attack' });
  const lunge = attackType.startsWith('smash') ? COMBAT.smashLunge : COMBAT.jabLunge;
  fighter.vx += fighter.facing * lunge;
}
function handleFighterAttacks(fighter, input, pressed, deltaTime) {
  if (handleHeldItemInput(fighter, pressed) || handleChargeInput(fighter, input, pressed, deltaTime)) return;
  startInputAttack(fighter, input, pressed);
  updateActiveAttack(fighter, deltaTime);
}

function handleHeldItemInput(fighter, pressed) {
  if (pressed.dropItemPressed && fighter.weapon) {
    dropHeldItem(fighter);
    return true;
  }
  if (fighter.weapon?.type === 'blaster' && fighter.weaponCooldown > 0) return true;
  if (fighter.hitstun <= 0 && pressed.jabPressed && fighter.weapon) {
    if (fighter.weaponCooldown > 0) return true;
    if (fighter.weapon.ammo > 0) {
      fireHeldItem(fighter);
      return true;
    }
  }
  return false;
}

function handleChargeInput(fighter, input, pressed, deltaTime) {
  if (input.special && !fighter.ultimateReady) {
    if (fighter.hitstun <= 0) {
      fighter.chargeFrames = Math.min(CHARGED_ATTACK.maximumFrames, fighter.chargeFrames + deltaTime);
    }
    return true;
  }
  if (!pressed.specialReleased || fighter.chargeFrames <= 0) return false;
  const chargeFrames = fighter.chargeFrames;
  fighter.chargeFrames = 0;
  if (fighter.hitstun <= 0 && chargeFrames >= getChargedAttackMinimumFrames(fighter)) {
    performChargedAttack(fighter, input, chargeFrames);
  }
  return false;
}

function getChargedAttackMinimumFrames(fighter) {
  if (fighter.duckId === 'santa') return 0;
  const chargedMove = getFighterMoveset(fighter).charged;
  if (chargedMove.type !== 'droid') return CHARGED_ATTACK.minimumFrames;
  return CHARGED_ATTACK.maximumFrames * CHARGED_ATTACK.gunProjectileMinimumRatio;
}

function startInputAttack(fighter, input, pressed) {
  if (fighter.hitstun > 0 || fighter.attackCooldown > 0) return;
  const moveset = getFighterMoveset(fighter);
  if (pressed.smashPressed) {
    const heavyMove = moveset.heavy;
    if (getFighterMoveSetId(fighter) === 'straw-hat' && input.down && !fighter.grounded) {
      startAttack(fighter, 'luffy-slam', CHARGED_ATTACK.luffySlamDuration, 0, heavyMove.cooldown);
      fighter.vy = Math.max(fighter.vy, CHARGED_ATTACK.luffySlamFallSpeed);
      fighter.luffySlamTriggered = false;
    } else {
      startAttack(fighter, input.up ? 'smash-up' : input.down ? 'smash-down' : 'smash-forward',
        heavyMove.duration, heavyMove.warmup, heavyMove.cooldown);
    }
    fighter.comboWindow = 0;
  } else if (pressed.jabPressed) {
    const lightMove = moveset.light;
    if (!fighter.grounded) {
      const aerialType = input.down ? 'air-down' : input.up ? 'air-up'
        : input.left || input.right ? 'air-forward' : 'air-neutral';
      fighter.comboWindow = 0;
      startAttack(fighter, aerialType, lightMove.duration ?? 22, lightMove.warmup ?? 3, lightMove.cooldown ?? 24);
    } else {
      fighter.comboStep = fighter.comboWindow > 0 ? fighter.comboStep % 3 + 1 : 1;
      fighter.comboWindow = 42;
      const attackType = input.up ? 'jab-up' : input.down ? 'jab-down' : 'jab-' + fighter.comboStep;
      startAttack(fighter, attackType, lightMove.duration ?? 14, lightMove.warmup ?? 2,
        lightMove.cooldown ?? [16, 18, 26][fighter.comboStep - 1]);
    }
  }
}

function updateActiveAttack(fighter, deltaTime) {
  if (fighter.attackWarmup > 0) {
    fighter.attackWarmup -= deltaTime;
    if (fighter.attackWarmup <= 0) fighter.attackActiveTimer = COMBAT.activeFrames;
  }
  if (fighter.attackActiveTimer > 0) {
    if (fighter.attackType.startsWith('smash') && !fighter.attackLungeApplied) {
      fighter.vx += fighter.facing * COMBAT.smashActiveLunge;
      fighter.attackLungeApplied = true;
    }
    resolveFighterAttack(fighter);
    fighter.attackActiveTimer = Math.max(0, fighter.attackActiveTimer - deltaTime);
  }
  if (fighter.attackTimer > 0) fighter.attackTimer = Math.max(0, fighter.attackTimer - deltaTime);
  else fighter.attackType = '';
}
function resolveFighterAttack(fighter) {
  if (fighter.attackType === 'sword-swing') {
    hitWithSword(fighter);
    return;
  }
  if (fighter.attackType === 'luffy-slam') return;
  const moveset = getFighterMoveset(fighter);
  if (fighter.attackType === 'charged-dash') {
    hitWithMove(fighter, fighter.attackType, chargedAttackPowers.get(fighter.id), COMBAT.jabRange + 18);
    return;
  }
  if (fighter.attackType === 'charged-klin') {
    hitWithMove(fighter, fighter.attackType, chargedAttackPowers.get(fighter.id), moveset.charged.range);
    return;
  }
  if (fighter.attackType.startsWith('smash')) {
    hitWithMove(fighter, fighter.attackType, moveset.heavy.damage, moveset.heavy.range);
    runtime.game.shake = Math.max(runtime.game.shake, 8);
    return;
  }
  const lightMove = moveset.light;
  if (lightMove.projectile) {
    if (!fighter.attackProjectileFired) {
      const projectile = createWeaponProjectile(fighter, lightMove.projectile, 0);
      if (getFighterMoveSetId(fighter) === 'leia') runtime.pendingGameEvents.push({ type: 'gunshot' });
      runtime.game.projectiles.push(projectile);
      fighter.attackProjectileFired = true;
    }
    return;
  }
  const defaultDamage = fighter.attackType.startsWith('air-')
    ? fighter.attackType === 'air-down' ? 8 : 6
    : [0, 4, 5, 7][fighter.comboStep] || 5;
  const defaultRange = fighter.attackType.startsWith('air-') ? COMBAT.jabRange + 10 : COMBAT.jabRange;
  hitWithMove(fighter, fighter.attackType, lightMove.damage ?? defaultDamage, lightMove.range ?? defaultRange);
}
function hitWithSword(attacker) {
  for (const target of runtime.game.entities) {
    if (target.id === attacker.id || attacker.attackHitIds.includes(target.id)) continue;
    if (target.eliminated || target.respawn > 0 || target.invuln > 0) continue;
    const distanceX = (target.x - attacker.x) * attacker.facing;
    if (distanceX < -COMBAT.targetHalfWidth || distanceX > ITEMS.swordRange) continue;
    if (Math.abs(target.y - attacker.y) > ITEMS.swordHitHeight) continue;
    attacker.attackHitIds.push(target.id);
    applyHit(attacker, target, ITEMS.swordDamage, false, '', attacker.y, ITEMS.weaponStrengthScale * 1.5);
    spawnParticles(target.x, target.y, '#a9f4ff', 12);
  }
}
function useFinalSmashInput(fighter, chargePressed) {
  if (chargePressed && fighter.ultimateReady && fighter.hitstun <= 0) beginFinalSmash(fighter);
}

function getFighterMoveset(fighter) {
  return WEAPON_MOVESETS[getFighterMoveSetId(fighter)] || DEFAULT_MOVESET;
}

function getFighterMoveSetId(fighter) {
  return runtime.accessories.find((accessory) => accessory.id === fighter.hatId)?.moveSetId || '';
}

function performChargedAttack(fighter, input, chargeFrames) {
  if (fighter.attackCooldown > 0) return;
  const move = getFighterMoveset(fighter).charged;
  const chargeRatio = Math.min(1, chargeFrames / CHARGED_ATTACK.maximumFrames);
  if (move.type === 'dash') return performChargedDash(fighter, move, chargeRatio);
  if (move.type === 'boomerang') return performChargedBoomerang(fighter, move, chargeRatio);
  if (move.type === 'stretch' || move.type === 'present' || move.type === 'droid') {
    return performChargedShot(fighter, move, chargeRatio, input);
  }
  if (move.type === 'debuff') return performChargedDebuff(fighter, move, chargeRatio);
  if (move.type === 'tree') return plantGrinchTree(fighter, move, chargeRatio);
}

function startChargedMelee(fighter, attackType, move, warmup = 0) {
  startAttack(fighter, attackType, 20, warmup, move.cooldown);
  chargedAttackPowers.set(fighter.id, move.damage);
  fighter.attackActiveTimer = warmup ? 0 : COMBAT.activeFrames;
}

function performChargedDash(fighter, move, chargeRatio) {
  const damage = move.damage + chargeRatio * CHARGED_ATTACK.chargedMeleeDamageBonus;
  startChargedMelee(fighter, 'charged-dash', { ...move, damage });
  const distance = CHARGED_ATTACK.dashMinimumDistance
    + (CHARGED_ATTACK.dashMaximumDistance - CHARGED_ATTACK.dashMinimumDistance) * chargeRatio;
  fighter.vx = fighter.facing * distance / CHARGED_ATTACK.dashTravelFrames;
  fighter.chargedDashTimer = CHARGED_ATTACK.dashTravelFrames;
}

function performChargedBoomerang(fighter, move, chargeRatio) {
  const projectile = createWeaponProjectile(fighter, move, chargeRatio);
  projectile.power = move.damage + chargeRatio * CHARGED_ATTACK.projectileDamageBonus;
  projectile.kind = 'boomerang';
  projectile.life = CHARGED_ATTACK.boomerangLife + chargeRatio * CHARGED_ATTACK.boomerangChargeLife;
  projectile.turnAfter = projectile.life / 2;
  projectile.initialSpeed = projectile.vx;
  projectile.pierce = true;
  runtime.game.projectiles.push(projectile);
  setChargedAttackCooldown(fighter, move.cooldown);
}

function performChargedShot(fighter, move, chargeRatio, input) {
  const projectile = createWeaponProjectile(fighter, move, chargeRatio, input);
  projectile.vx = fighter.facing * (move.speed + chargeRatio * CHARGED_ATTACK.projectileSpeedBonus)
    * (input.up || input.down ? 0.72 : 1);
  if (input.up) projectile.vy = -(move.speed + chargeRatio * CHARGED_ATTACK.projectileSpeedBonus) * 0.72;
  if (input.down) projectile.vy = (move.speed + chargeRatio * CHARGED_ATTACK.projectileSpeedBonus) * 0.72;
  projectile.life = COMBAT.weaponProjectileLife + chargeRatio * CHARGED_ATTACK.projectileChargeLife;
  projectile.scale = move.type === 'present' ? 1 + chargeRatio * CHARGED_ATTACK.presentScaleBonus : 1;
  projectile.radius = move.radius + chargeRatio
    * (move.type === 'present' ? CHARGED_ATTACK.presentRadiusBonus : CHARGED_ATTACK.projectileRadiusBonus);
  const damageBonus = move.type === 'droid'
    ? CHARGED_ATTACK.droidProjectileDamageBonus
    : CHARGED_ATTACK.projectileDamageBonus;
  projectile.power = move.damage + chargeRatio * damageBonus;
  projectile.gravity = move.type === 'droid' ? CHARGED_ATTACK.droidGravity : 0;
  projectile.spriteType = move.type === 'droid' ? 'charged' : '';
  if (move.type === 'droid') projectile.showWeaponSprite = true;
  projectile.special = true;
  if (move.type === 'stretch') {
    projectile.pierce = true;
    projectile.returning = false;
    projectile.turnAfter = CHARGED_ATTACK.stretchTurnFrames;
    projectile.pullOnReturn = true;
    projectile.returnHitIds = [];
  }
  runtime.game.projectiles.push(projectile);
  setChargedAttackCooldown(fighter, move.cooldown);
}

function performChargedDebuff(fighter, move, chargeRatio) {
  const damage = move.damage + chargeRatio * CHARGED_ATTACK.chargedMeleeDamageBonus;
  startChargedMelee(fighter, 'charged-klin', { ...move, damage });
}

function plantGrinchTree(fighter, move, chargeRatio) {
  const chargeScale = Math.max(CHARGED_ATTACK.minimumFrames / CHARGED_ATTACK.maximumFrames, chargeRatio);
  runtime.game.treeZones = [];
  runtime.game.treeZones.push({ ownerId: fighter.id, x: fighter.x,
    y: runtime.game.stageLayout.floorY - CHARGED_ATTACK.treeYOffset,
    radius: CHARGED_ATTACK.treeRadius + chargeScale * CHARGED_ATTACK.chargedTreeRadiusBonus,
    life: CHARGED_ATTACK.treeDuration + chargeScale * CHARGED_ATTACK.chargedTreeDurationBonus });
  setChargedAttackCooldown(fighter, move.cooldown);
  spawnParticles(fighter.x, runtime.game.stageLayout.floorY - CHARGED_ATTACK.treeParticleYOffset,
    '#70d778', CHARGED_ATTACK.treeParticleCount);
}

function setChargedAttackCooldown(fighter, cooldown) {
  fighter.attackCooldown = cooldown;
  runtime.pendingGameEvents.push({ type: 'attack' });
}

function createWeaponProjectile(fighter, move, chargeRatio, input = {}) {
  const accessory = runtime.accessories.find((candidate) => candidate.id === fighter.hatId);
  const forwardOffset = accessory?.projectileOriginX === undefined ? COMBAT.weaponProjectileForwardOffset : 0;
  const projectileX = fighter.x + fighter.facing * ((accessory?.projectileOriginX ?? accessory?.weaponOffsetX ?? COMBAT.jabRange)
    + forwardOffset);
  const projectileY = fighter.y + (accessory?.projectileOriginY ?? accessory?.weaponOffsetY ?? COMBAT.attackOriginYOffset);
  const projectile = {
    ownerId: fighter.id,
    kind: getFighterMoveSetId(fighter) === 'leia' ? 'bullet' : 'weapon-projectile',
    weaponId: fighter.hatId,
    x: projectileX,
    y: projectileY,
    vx: fighter.facing * (move.speed || 8) * (input.up || input.down ? 0.72 : 1),
    vy: input.up ? -(move.speed || 8) * 0.72 : input.down ? (move.speed || 8) * 0.72 : 0,
    life: COMBAT.weaponProjectileLife,
    radius: move.radius || 13,
    color: move.color || '#ffe17b',
    power: move.damage || 7,
    gravity: move.gravity || 0,
    hitIds: [],
    showWeaponSprite: getFighterMoveSetId(fighter) !== 'leia',
    special: false,
  };
  spawnParticles(projectileX, projectileY, projectile.color, 10 + Math.round(chargeRatio * 5));
  return projectile;
}

function advanceFighterPhysics(fighter, deltaTime) {
  const previousX = fighter.x;
  const previousY = fighter.y;
  const wasGrounded = fighter.grounded;
  fighter.vy += PHYSICS.gravity * deltaTime;
  fighter.x += fighter.vx * deltaTime;
  collideWithStageWalls(fighter, previousX);
  fighter.y += fighter.vy * deltaTime;
  fighter.grounded = false;
  const stage = runtime.game.stageLayout;
  for (const platform of stage.platforms) landOnPlatform(fighter, platform, previousY, wasGrounded);
  landOnMainStage(fighter, previousY, wasGrounded);
  if (!fighter.grounded) tryGrabLedge(fighter, stage, previousX, previousY);
  updateFighterAnimationTimers(fighter, deltaTime);
  handleFighterRingOut(fighter);
  fighter.x = Math.max(stage.blastLeft - 40, Math.min(stage.blastRight + 40, fighter.x));
}
function tryGrabLedge(fighter, stage, previousX, previousY) {
  if (fighter.vy < 0 || fighter.hitstun > 0 || fighter.ledgeRegrabCooldown > 0) return;
  const ledges = stage.platforms.filter((platform) => platform.kind !== 'wall').map((platform) => ({
    left: platform.x,
    right: platform.x + platform.w,
    top: platform.y,
  }));
  ledges.push({
    left: stage.playableLeft,
    right: stage.playableRight,
    top: stage.floorY,
  });

  const nearbyLedge = ledges.find((ledge) => {
    const verticalMin = Math.min(previousY, fighter.y);
    const verticalMax = Math.max(previousY, fighter.y);
    const nearVerticalEdge = verticalMax >= ledge.top - LEDGE.catchAboveTop
      && verticalMin <= ledge.top + LEDGE.catchBelowTop;
    const horizontalMin = Math.min(previousX, fighter.x);
    const horizontalMax = Math.max(previousX, fighter.x);
    const nearLeftEdge = horizontalMax >= ledge.left - LEDGE.catchDistance
      && horizontalMin <= ledge.left;
    const nearRightEdge = horizontalMax >= ledge.right
      && horizontalMin <= ledge.right + LEDGE.catchDistance;
    const side = nearLeftEdge ? -1 : 1;
    return nearVerticalEdge
      && (nearLeftEdge || nearRightEdge)
      && !isLedgeOccupied(ledge, side);
  });
  if (!nearbyLedge) return;

  const cameFromLeft = previousX < nearbyLedge.left && fighter.x <= nearbyLedge.right;
  const side = fighter.x < nearbyLedge.left || cameFromLeft ? -1 : 1;
  fighter.ledgeGrabbed = true;
  fighter.groundedPlatformY = null;
  fighter.ledgeHangTimer = LEDGE.hangDurationSeconds * TIMING.simulationFramesPerSecond;
  fighter.ledgeSide = side;
  fighter.x = side < 0
    ? nearbyLedge.left - LEDGE.hangOffsetX
    : nearbyLedge.right + LEDGE.hangOffsetX;
  fighter.y = nearbyLedge.top + LEDGE.hangOffsetY;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.facing = -side;
  fighter.attackType = '';
  fighter.attackWarmup = 0;
  fighter.attackActiveTimer = 0;
  fighter.jumpPose = 0;
  fighter.landSquash = 0;
  spawnParticles(fighter.x, fighter.y - 20, fighter.color, 8);
}
function isLedgeOccupied(ledge, side) {
  const ledgeX = side < 0
    ? ledge.left - LEDGE.hangOffsetX
    : ledge.right + LEDGE.hangOffsetX;
  return runtime.game.entities.some((otherFighter) => {
    if (!otherFighter.ledgeGrabbed || otherFighter.ledgeSide !== side) return false;
    const sameEdge = Math.abs(otherFighter.y - (ledge.top + LEDGE.hangOffsetY)) < 2;
    return sameEdge && Math.abs(otherFighter.x - ledgeX) < LEDGE.hangOffsetX;
  });
}
function updateFighterOnLedge(fighter, input, pressed) {
  if (fighter.ledgeHangTimer <= 0) {
    dropFighterFromLedge(fighter);
    return;
  }
  const side = fighter.ledgeSide;
  fighter.x = Math.round(fighter.x);
  fighter.vx = 0;
  fighter.vy = 0;
  const jumpPressed = input.jump && !fighter.jumpHeld;
  fighter.jumpHeld = !!input.jump;
  if (jumpPressed) {
    releaseFighterFromLedge(fighter);
    fighter.jumpCount = 1;
    fighter.jumpStyle = 1;
    fighter.jumpPose = 18;
    fighter.vy = LEDGE.recoverySpeed;
    fighter.vx = -side * LEDGE.recoveryInwardSpeed;
    fighter.invuln = Math.max(fighter.invuln, LEDGE.releaseInvulnerability);
    return;
  }
  if (pressed.jabPressed || pressed.smashPressed) {
    releaseFighterFromLedge(fighter);
    startAttack(fighter, pressed.smashPressed ? 'smash-forward' : 'jab-1', 18, 2, 24);
    fighter.vy = -3;
    fighter.vx = -side * LEDGE.recoveryInwardSpeed;
    return;
  }
  const movingAway = side < 0 ? input.left : input.right;
  if (input.down || movingAway) dropFighterFromLedge(fighter);
}
function releaseFighterFromLedge(fighter) {
  fighter.ledgeGrabbed = false;
  fighter.ledgeSide = 0;
  fighter.ledgeHangTimer = 0;
  fighter.groundedPlatformY = null;
  fighter.ledgeRegrabCooldown = LEDGE.regrabDelay;
  fighter.grounded = false;
}
function dropFighterFromLedge(fighter) {
  const side = fighter.ledgeSide;
  releaseFighterFromLedge(fighter);
  fighter.vx = side * 2.2;
  fighter.vy = LEDGE.dropSpeed;
}
function landOnPlatform(fighter, platform, previousY, wasGrounded) {
  if (platform.kind === 'wall') return;
  if (!platform.solid && fighter.dropThroughTimer > 0 && fighter.dropThroughPlatformY === platform.y) return;
  const crossesPlatform = fighter.vy >= 0 && previousY + 38 <= platform.y && fighter.y + 38 >= platform.y;
  const overlapsPlatform = fighter.x > platform.x - 20 && fighter.x < platform.x + platform.w + 20;
  if (!crossesPlatform || !overlapsPlatform) return;
  if (!wasGrounded) {
    fighter.landSquash = 7;
    spawnParticles(fighter.x, fighter.y + 34, fighter.color, 7);
  }
  fighter.y = platform.y - 38;
  fighter.vy = 0;
  fighter.grounded = true;
  fighter.groundedPlatformY = platform.y;
  if (!wasGrounded) triggerLuffySlam(fighter);
}
function collideWithStageWalls(fighter, previousX) {
  for (const wall of runtime.game.stageLayout.platforms) {
    if (wall.kind !== 'wall' || fighter.y + 30 <= wall.y || fighter.y - 30 >= wall.y + wall.h) continue;
    const crossedLeft = previousX + 20 <= wall.x && fighter.x + 20 > wall.x;
    const crossedRight = previousX - 20 >= wall.x + wall.w && fighter.x - 20 < wall.x + wall.w;
    if (crossedLeft) fighter.x = wall.x - 20;
    else if (crossedRight) fighter.x = wall.x + wall.w + 20;
    else continue;
    fighter.vx = 0;
  }
}
function landOnMainStage(fighter, previousY, wasGrounded) {
  const stage = runtime.game.stageLayout;
  if (fighter.y + 38 < stage.floorY || fighter.x <= stage.playableLeft || fighter.x >= stage.playableRight) return;
  if (!wasGrounded) {
    fighter.landSquash = 8;
    spawnParticles(fighter.x, fighter.y + 34, fighter.color, 9);
  }
  fighter.y = stage.floorY - 38;
  fighter.vy = 0;
  fighter.grounded = true;
  fighter.groundedPlatformY = null;
  if (!wasGrounded) triggerLuffySlam(fighter);
}
function updateFighterAnimationTimers(fighter, deltaTime) {
  if (fighter.grounded) fighter.jumpCount = 0;
  fighter.walkPhase = (fighter.walkPhase || 0) + Math.abs(fighter.vx) * 0.075;
  fighter.jumpPose = Math.max(0, (fighter.jumpPose || 0) - deltaTime);
  fighter.landSquash = Math.max(0, (fighter.landSquash || 0) - deltaTime);
}
function handleFighterRingOut(fighter) {
  const stage = runtime.game.stageLayout;
  if (fighter.y >= stage.blastTop && fighter.y <= stage.blastY
      && fighter.x >= stage.blastLeft && fighter.x <= stage.blastRight) return;
  if (fighter.trainingDummy) {
    resetTrainingDummy(fighter, stage);
    return;
  }
  if (runtime.game.training && runtime.game.infiniteStocks) {
    fighter.falls += 1;
    fighter.stocks = fighter.maxStocks;
    fighter.respawn = 55;
    fighter.x = stage.width * 0.35;
    fighter.y = 260;
    fighter.vx = 0;
    fighter.vy = 0;
    return;
  }
  if (fighter.x < stage.blastLeft || fighter.x > stage.blastRight) {
    runtime.game.koEffects.push({ side: fighter.x < 0 ? 'left' : 'right', y: Math.max(48, Math.min(stage.floorY - 38, fighter.y)), life: KO_EFFECT.lifetime, max: KO_EFFECT.lifetime });
  }
  fighter.falls += 1;
  const attacker = runtime.game.entities.find((candidate) => candidate.id === fighter.lastAttackerId);
  if (attacker && runtime.game.elapsedTime - fighter.lastHitAt < 180) attacker.kos += 1;
  if (runtime.game.rulesMode === 'stamina') {
    fighter.damage = BATTLE_RULES.staminaHealth;
    fighter.stocks = 0;
    fighter.eliminated = true;
  } else fighter.stocks -= 1;
  if (fighter.stocks <= 0) fighter.eliminated = true;
  else fighter.respawn = 55;
  fighter.weapon = null;
  fighter.overshield = 0;
  fighter.overshieldDelay = 0;
  fighter.isaacSlowTimer = 0;
  fighter.x = Math.max(stage.width * 0.15, Math.min(stage.width * 0.85, fighter.x));
  fighter.y = 260;
  const particleX = Math.max(stage.width * 0.12, Math.min(stage.width * 0.88, fighter.x));
  spawnParticles(particleX, Math.min(stage.floorY + 80, fighter.y), fighter.color, fighter.stocks <= 0 ? 54 : 28);
  runtime.game.shake = Math.max(runtime.game.shake, fighter.stocks <= 0 ? COMBAT.finalRingOutShake : COMBAT.sideRingOutShake);
  runtime.pendingGameEvents.push({ type: 'ko', fighterId: fighter.id, playerName: fighter.name });
}

function resetTrainingDummy(fighter, stage) {
  fighter.x = stage.width * 0.62;
  fighter.y = stage.floorY - 38;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.damage = 0;
  fighter.respawn = 0;
  fighter.eliminated = false;
  fighter.stocks = fighter.maxStocks;
  fighter.invuln = 30;
}

function updateStageHazard(deltaTime) {
  const game = runtime.game;
  game.hazardTimer -= deltaTime;
  if (game.hazardTimer <= 0) {
    game.hazardTimer = MATCH_OPTIONS.hazardCycle;
    const stageIndex = game.stageId.length % 3;
    game.hazard = {
      type: ['crosswind', 'updraft', 'surge'][stageIndex],
      direction: Math.random() < 0.5 ? -1 : 1,
      timer: MATCH_OPTIONS.hazardDuration,
    };
    runtime.pendingGameEvents.push({ type: 'stage-hazard', hazard: game.hazard.type });
  }
  if (!game.hazard || game.hazard.timer <= 0) return;
  game.hazard.timer = Math.max(0, game.hazard.timer - deltaTime);
  for (const fighter of game.entities) {
    if (fighter.eliminated || fighter.trainingDummy) continue;
    if (game.hazard.type === 'crosswind') fighter.vx += game.hazard.direction * MATCH_OPTIONS.hazardPush * deltaTime;
    if (game.hazard.type === 'updraft' && !fighter.grounded) fighter.vy -= MATCH_OPTIONS.hazardPush * 0.35 * deltaTime;
    if (game.hazard.type === 'surge' && fighter.grounded) fighter.vx += game.hazard.direction * MATCH_OPTIONS.hazardPush * 0.55 * deltaTime;
  }
}

function updateTreeZones(deltaTime) {
  for (const tree of runtime.game.treeZones || []) tree.life = Math.max(0, tree.life - deltaTime);
  runtime.game.treeZones = (runtime.game.treeZones || []).filter((tree) => tree.life > 0);
}
function updateProjectiles(deltaTime) {
  for (const projectile of runtime.game.projectiles) {
    if (projectile.life <= 0) continue;
    if (projectile.kind === 'isaac-throwable') {
      updateIsaacThrowable(projectile, deltaTime);
      continue;
    }
    if (projectile.kind === 'isaac-puddle') {
      updateIsaacPuddle(projectile, deltaTime);
      continue;
    }
    const previousY = projectile.y;
    projectile.x += projectile.vx;
    if (projectile.kind === 'bomb' || projectile.kind === 'banana') projectile.vy += 0.12 * deltaTime;
    if (projectile.gravity) projectile.vy += projectile.gravity * deltaTime;
    projectile.y += (projectile.vy || 0) * deltaTime;
    projectile.life -= deltaTime;
    updateReturningProjectile(projectile);
    const owner = runtime.game.entities.find((fighter) => fighter.id === projectile.ownerId);
    if (!owner) continue;
    if (hitSmashBall(owner, 'projectile', projectile.radius + 5)) {
      projectile.life = 0;
      continue;
    }
    for (const target of runtime.game.entities) {
      if (target.id === owner.id || target.eliminated || target.respawn > 0 || target.invuln > 0) continue;
      const alreadyHit = projectile.hitIds?.includes(target.id);
      if (alreadyHit && !(projectile.pullOnReturn && projectile.returning
          && !projectile.returnHitIds.includes(target.id))) continue;
      const overlapsX = Math.abs(target.x - projectile.x) < projectile.radius + COMBAT.projectileHitWidth;
      const overlapsY = Math.abs(target.y - projectile.y) < projectile.radius + COMBAT.projectileHitHeight;
      if (!overlapsX || !overlapsY) continue;
      if (alreadyHit) {
        pullTargetTowardFighter(owner, target);
        projectile.returnHitIds.push(target.id);
        continue;
      }
      const isSpecialProjectile = projectile.special ?? projectile.kind !== 'bullet';
      const projectileStrengthScale = projectile.weaponId
        ? isSpecialProjectile ? COMBAT.specialStrengthDamageScale : COMBAT.normalStrengthDamageScale
        : ITEMS.weaponStrengthScale;
      applyHit(owner, target, projectile.power, isSpecialProjectile, '', Math.min(previousY, projectile.y),
        projectileStrengthScale);
      if (projectile.pullOnReturn && projectile.returning) {
        pullTargetTowardFighter(owner, target);
        projectile.returnHitIds.push(target.id);
      }
      spawnParticles(projectile.x, projectile.y, projectile.color, 16);
      if (projectile.pierce) {
        projectile.hitIds.push(target.id);
        continue;
      }
      projectile.life = 0;
      break;
    }
    if (projectile.x < 25 || projectile.x > runtime.game.stageLayout.width - 25) projectile.life = 0;
  }
  runtime.game.projectiles = runtime.game.projectiles.filter((projectile) => projectile.life > 0);
}

function pullTargetTowardFighter(owner, target) {
  target.vx = Math.sign(owner.x - target.x) * CHARGED_ATTACK.luffyPullSpeed;
  target.vy = CHARGED_ATTACK.luffyPullLift;
}

function updateReturningProjectile(projectile) {
  if (!projectile.turnAfter || projectile.returning || projectile.life > projectile.turnAfter) return;
  projectile.returning = true;
  projectile.vx = -Math.sign(projectile.initialSpeed || projectile.vx) * Math.abs(projectile.initialSpeed || projectile.vx);
}

function updateIsaacThrowable(projectile, deltaTime) {
  const stage = runtime.game.stageLayout;
  const previousY = projectile.y;
  projectile.vy += ITEMS.isaacThrowGravity * deltaTime;
  projectile.x += projectile.vx * deltaTime;
  projectile.y += projectile.vy * deltaTime;
  projectile.life -= deltaTime;
  if (projectile.life <= 0 || projectile.x < 25 || projectile.x > stage.width - 25) {
    projectile.life = 0;
    return;
  }

  const landedPlatform = stage.platforms.find((platform) => (
    projectile.vy >= 0
    && previousY + projectile.radius <= platform.y
    && projectile.y + projectile.radius >= platform.y
    && projectile.x >= platform.x
    && projectile.x <= platform.x + platform.w
  ));
  if (landedPlatform) {
    landIsaacTear(projectile, landedPlatform.y);
    return;
  }
  if (projectile.y + projectile.radius >= stage.floorY) {
    if (projectile.x >= stage.playableLeft && projectile.x <= stage.playableRight) {
      landIsaacTear(projectile, stage.floorY);
    } else {
      projectile.life = 0;
    }
  }
}

function landIsaacTear(projectile, surfaceY) {
  projectile.kind = 'isaac-puddle';
  projectile.y = surfaceY - ITEMS.isaacPuddleLandingOffset;
  projectile.vx = 0;
  projectile.vy = 0;
  projectile.life = ITEMS.isaacTrapDuration;
  projectile.radius = ITEMS.isaacPuddleRadius;
  projectile.hitCooldowns = {};
  spawnParticles(projectile.x, projectile.y, '#ff7045', 18);
  spawnRingEffect(projectile.x, projectile.y, '#ff9b6e', ITEMS.isaacPuddleRadius, VFX.gunShotRingLifetime);
}

function updateIsaacPuddle(puddle, deltaTime) {
  puddle.life -= deltaTime;
  const owner = runtime.game.entities.find((fighter) => fighter.id === puddle.ownerId);
  if (!owner) return;
  for (const [targetId, cooldown] of Object.entries(puddle.hitCooldowns)) {
    puddle.hitCooldowns[targetId] = Math.max(0, cooldown - deltaTime);
  }
  for (const target of runtime.game.entities) {
    if (target.id === owner.id || target.eliminated || target.respawn > 0) continue;
    if (Math.hypot(target.x - puddle.x, target.y + 18 - puddle.y) > puddle.radius) continue;
    target.isaacSlowTimer = Math.max(target.isaacSlowTimer, ITEMS.isaacSlowDuration);
    if ((puddle.hitCooldowns[target.id] || 0) > 0 || target.invuln > 0) continue;
    applyHit(owner, target, puddle.power, false, '', owner.y, ITEMS.weaponStrengthScale);
    puddle.hitCooldowns[target.id] = ITEMS.isaacTrapHitCooldown;
  }
}
function checkForMatchWinner() {
  if (runtime.game.training) return;
  const remainingFighters = runtime.game.entities.filter((fighter) => !fighter.eliminated);
  let winner = remainingFighters[0] || null;
  if (remainingFighters.length > 1 && runtime.game.rulesMode === 'timed' && runtime.game.timeRemaining <= 0) {
    const ranked = [...remainingFighters].sort((left, right) => right.stocks - left.stocks || left.damage - right.damage);
    const tied = ranked.length > 1 && ranked[0].stocks === ranked[1].stocks && ranked[0].damage === ranked[1].damage;
    winner = tied ? null : ranked[0];
  } else if (remainingFighters.length > 1) return;
  runtime.game.smashBall = null;
  runtime.game.projectiles = [];
  runtime.game.finished = true;
  runtime.game.winnerId = winner?.id || null;
  runtime.game.needsFinalSnapshot = true;
  runtime.matchResultRendered = false;
}

function resetTraining() {
  const game = runtime.game;
  if (!game.training) return;
  for (const fighter of game.entities) {
    fighter.damage = 0;
    fighter.damageTaken = 0;
    fighter.damageDealt = 0;
    fighter.kos = 0;
    fighter.falls = 0;
    fighter.stocks = fighter.maxStocks;
    fighter.eliminated = false;
    fighter.respawn = 0;
    fighter.invuln = 0;
    fighter.weapon = null;
    fighter.attackType = '';
    fighter.attackTimer = 0;
    fighter.hitstun = 0;
    fighter.comboStep = 0;
    fighter.comboWindow = 0;
    fighter.attackCooldown = 0;
    fighter.gustBoostTimer = 0;
    fighter.overshield = 0;
    fighter.overshieldDelay = 0;
    fighter.chargeFrames = 0;
    fighter.chargedDashTimer = 0;
    fighter.debuffTimer = 0;
    fighter.damageOutputScale = 1;
    fighter.knockbackOutputScale = 1;
    fighter.isaacSlowTimer = 0;
    fighter.attackWarmup = 0;
    fighter.attackActiveTimer = 0;
    fighter.jumpCount = 0;
    fighter.jumpPose = 0;
    fighter.grounded = true;
    fighter.x = fighter.spawnX;
    fighter.y = game.stageLayout.floorY - 38;
    fighter.vx = 0;
    fighter.vy = 0;
  }
  game.projectiles = [];
  game.treeZones = [];
  game.items = [];
  game.particles = [];
  game.koEffects = [];
  game.smashBall = null;
  game.cinematic = null;
  game.hazard = null;
  game.hazardTimer = MATCH_OPTIONS.hazardCycle;
  game.shake = 0;
  game.elapsedTime = 0;
  game.finished = false;
  game.active = true;
  game.winnerId = null;
}

return { createMatch, removeDisconnectedFighter, resetTraining, updateGameSimulation };
}
