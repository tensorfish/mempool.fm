// Parameterized hand-inked Little Penguin Actor system for mempool.fm.
// Preserves 100% of the authentic Australian glass-mural penguin soul:
// - Contact shadow, 3-toe stick feet anchored to body transform, cheerful far flipper
// - Opaque belly mask, misregistered gouache wash-lag spring (k=120, d=13), crown shade glaze
// - Double-pass soot/chalk keyline, kinetic-only 8fps 3-frame line boil, hand-hatched near wing
// - Articulating 2-triangle beak, blinking pinprick eye, squash-stretch (k=220, d=16)
// - Non-slip waddle, coyote-hop/flap-glide, belly-slide with sparks, chirp + concentric sunburst
// Extended with expressive roles ('hero' | 'tx' | 'builder' | 'crew'), props, and 60fps LOD.

import { getActiveTheme, getTxKindStyle, normalizeTxKind } from './themes.js';
import {
  drawInkPath,
  drawWashShape,
  drawStenciledTag,
  measureTextFast,
} from './ink.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function flipEase(u) {
  const t = clamp(u, 0, 1);
  // Immediate takeoff whip, fast tucked spin across inverted apex, clean open-out to upright
  const s = t * t * (3 - 2 * t);
  return t * 0.22 + s * 0.78;
}

const FLIP_PIVOT_Y = -50; // Canonical torso center of mass (feet at y=0, crown at y=-93)

function rotatePt(pt, pivotX, pivotY, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = pt.x - pivotX;
  const dy = pt.y - pivotY;
  return {
    x: pivotX + dx * c - dy * s,
    y: pivotY + dx * s + dy * c,
  };
}

// Base silhouette geometry in canonical penguin units (feet at y=0, crown at y=-93)
const BODY_PTS = [
  { x: 3, y: -93 },
  { x: 14, y: -90 },
  { x: 21, y: -81 },
  { x: 22, y: -71 },
  { x: 24, y: -56 },
  { x: 23, y: -37 },
  { x: 18, y: -21 },
  { x: 9, y: -12 },
  { x: -7, y: -11 },
  { x: -23, y: -15 },
  { x: -29, y: -27 },
  { x: -26, y: -49 },
  { x: -19, y: -71 },
  { x: -10, y: -88 },
];

const TAUPE_WASH_PTS = [
  { x: 4, y: -94 },
  { x: 16, y: -90 },
  { x: 22, y: -80 },
  { x: 21, y: -69 },
  { x: 12, y: -62 },
  { x: 3, y: -53 },
  { x: -2, y: -37 },
  { x: -5, y: -22 },
  { x: -12, y: -14 },
  { x: -26, y: -15 },
  { x: -33, y: -26 },
  { x: -30, y: -50 },
  { x: -21, y: -72 },
  { x: -11, y: -89 },
];

const CROWN_SHADE_PTS = [
  { x: 1, y: -92 },
  { x: 13, y: -87 },
  { x: 14, y: -74 },
  { x: -4, y: -70 },
  { x: -18, y: -72 },
  { x: -10, y: -87 },
];

const FAR_WING_RAW = [
  { x: 13, y: -61 },
  { x: 24, y: -56 },
  { x: 35, y: -47 },
  { x: 38, y: -41 },
  { x: 33, y: -38 },
  { x: 23, y: -42 },
  { x: 13, y: -49 },
];

const NEAR_WING_RAW = [
  { x: -1, y: -67 },
  { x: 4, y: -59 },
  { x: 2, y: -44 },
  { x: -4, y: -30 },
  { x: -12, y: -23 },
  { x: -18, y: -27 },
  { x: -18, y: -42 },
  { x: -12, y: -58 },
];

export class PenguinActor {
  constructor(x, y, opts = {}) {
    this.id = opts.id || Math.random().toString(36).slice(2, 9);
    this.role = opts.role || 'hero'; // 'hero' | 'tx' | 'builder' | 'crew'
    this.crewType = opts.crewType || null; // 'proposer' | 'hauler'
    this.scale = opts.scale ?? (this.role === 'hero' ? 0.84 : this.role === 'builder' ? 0.60 : 0.48);
    this.lod = opts.lod || (this.scale >= 0.56 || this.role !== 'tx' ? 'full' : 'compact');
    this.seed = opts.seed ?? Math.floor(Math.random() * 900 + 10);

    // Role metadata
    this.tx = opts.tx || null;
    this.txKind = normalizeTxKind(opts.txKind || opts.tx?.kind || 'transfer');
    this.builderName = opts.builderName || null;
    this.accentColor = opts.accentColor || null;
    this.washColor = opts.washColor || null;
    this.washDeepColor = opts.washDeepColor || null;

    // Spatial state
    this.x = x;
    this.y = y; // feet contact Y
    this.vx = opts.vx ?? 0;
    this.vy = opts.vy ?? 0;

    this.facing = opts.facing ?? 1;
    this.visualScaleX = this.facing;
    this.scaleX = 1;
    this.scaleY = 1;
    this.scaleVelX = 0;
    this.scaleVelY = 0;

    this.grounded = true;
    this.activePlatform = null;
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;
    this.dropThroughTimer = 0;
    this.shadowY = y;

    // Acrobatic 360° inflatable-penguin flip state
    this.flipActive = false;
    this.flipDir = -1;          // +1 = frontflip (head-first), -1 = backflip (feet-over-beak)
    this.flipProgress = 0;      // 0..1 normalized spin progress
    this.flipDuration = 0.54;   // airtime-matched spin duration (s)
    this.flipAngle = 0;         // current rotation around torso center (radians)
    this.flipTuck = 0;          // 0..1 plump mid-flip tuck intensity
    this.flipLandTimer = 0;     // post-flip "stuck the landing!" flipper flare & wobble
    this.flipLandMaxDur = 0.42;
    this.flipLandDir = -1;
    this.wasFlippingAirborne = false;

    // Animation state
    this.walkPhase = opts.walkPhase ?? Math.random() * Math.PI * 2;
    this.lastStepHalf = Math.floor(this.walkPhase / Math.PI);
    this.moveBlend = 0;
    this.flapPhase = 0;
    this.isGliding = false;
    this.isSliding = Boolean(opts.startSliding);
    this.slideBlend = this.isSliding ? 1 : 0;

    // Idle & expressive props
    this.blinkTimer = 1.4 + Math.random() * 3.0;
    this.isBlinking = false;
    this.chirpTimer = 0;
    this.idleTimer = 0;
    this.headTilt = 0;
    this.targetHeadTilt = 0;

    // Builder / Crew / Foreman action timers
    this.pickaxePhase = 0;     // 0..1 swing animation for builder penguins
    this.pickaxeTimer = 0;
    this.bidPaddleTimer = 0;   // 0..0.95 mini auction paddle flash ("BID ↑")
    this.foremanWaveTimer = 0; // 0..1.05 quarry foreman signal paddle wave
    this.foremanCallout = '';
    this.foremanCalloutTimer = 0;
    this.foremanCalloutMaxDur = 1.35;
    this.foremanCalloutColor = null;
    this.stampTimer = 0;       // 0..0.65 proposer wax stamp slam
    this.stampRaise = 0;       // 0..1 overhead mallet windup during proposer leap
    this.heaveEffort = 0;      // 0..1 hauler pushing lean
    this.kinematic = Boolean(opts.kinematic); // direct synchronous positioning for crew choreography
    this.carryingOre = this.role === 'tx';
    this.oreDelivered = false;
    this.fadeAlpha = 1;
    this.opacityOverride = 1;
    this.dimmed = false;
    this.spotlighted = false;
    this.hovered = false;
    this.selected = false;

    // Tx penguin autonomy
    this.targetX = opts.targetX ?? null;
    this.targetMoundIdx = opts.targetMoundIdx ?? 0;
    this.groundFloorY = opts.groundFloorY ?? null;
    this.cruiseSpeed = opts.cruiseSpeed ?? 95;
    this.hopCooldown = 0.6 + Math.random() * 1.4;
    this.state = opts.state || 'entering'; // 'entering' | 'delivering' | 'exiting' | 'done'
    this.lingerTimer = 0;

    // Misregistered watercolor wash spring lag (k=120, d=13)
    this.washLagX = -2.2 * this.facing;
    this.washLagY = 1.4;
    this.washVelX = 0;
    this.washVelY = 0;
    this.kineticTimer = 0;

    this.enableWashLag = opts.enableWashLag ?? true;
    this.enableLineBoil = opts.enableLineBoil ?? true;
  }

  getBounds() {
    const s = this.scale;
    return {
      x: this.x - 28 * s,
      y: this.y - 96 * s,
      w: 56 * s,
      h: 96 * s,
    };
  }

  hitTest(wx, wy, pad = 10) {
    const b = this.getBounds();
    return (
      wx >= b.x - pad &&
      wx <= b.x + b.w + pad &&
      wy >= b.y - pad &&
      wy <= b.y + b.h + pad
    );
  }

  triggerChirp(world, audio, bloomColor = null) {
    const theme = getActiveTheme();
    this.chirpTimer = 0.34;
    this.kineticTimer = Math.max(this.kineticTimer, 0.42);
    this.scaleY = 1.11;
    this.scaleX = 0.91;
    this.washVelY -= 42;
    if (audio) audio.chirp(this.role === 'hero' ? 1.0 : 1.12);
    if (world) {
      world.spawnBloom(
        this.x + this.facing * 32 * this.scale,
        this.y - 72 * this.scale,
        bloomColor || this.accentColor || theme.tangerine,
        36 * Math.max(0.7, this.scale)
      );
    }
  }

  startFlip(dir = null, duration = 0.54) {
    // Choose frontflip (+1) when moving briskly forward, standing backflip (-1) when stationary/celebrating
    let resolvedDir = dir;
    if (resolvedDir !== 1 && resolvedDir !== -1) {
      const forwardSpeed = this.vx * this.facing;
      resolvedDir = forwardSpeed > 42 ? 1 : -1;
    }
    this.flipActive = true;
    this.flipDir = resolvedDir;
    this.flipProgress = 0;
    this.flipDuration = clamp(duration, 0.34, 0.85);
    this.flipAngle = 0;
    this.flipTuck = 0;
    this.flipLandTimer = 0;
    this.flipLandDir = resolvedDir;
    this.wasFlippingAirborne = true;
    // Slight rotational momentum kick into the misregistered gouache wash lag
    this.washVelX -= resolvedDir * this.facing * 58;
    this.washVelY += 72;
  }

  setKinematicFlip(progress01, dir = 1) {
    const u = clamp(progress01, 0, 1);
    const d = dir >= 0 ? 1 : -1;
    this.flipActive = u > 0.001 && u < 0.999;
    this.flipDir = d;
    this.flipLandDir = d;
    this.flipProgress = u;
    this.flipAngle = d * flipEase(u) * Math.PI * 2;
    this.flipTuck = Math.sin(u * Math.PI);
    this.wasFlippingAirborne = u > 0.01;
    if (u > 0.01 && u < 0.99) {
      this.kineticTimer = Math.max(this.kineticTimer, 0.25);
    }
  }

  finishFlipLanding(impact = 0.9, world = null) {
    const hadFlip = this.flipActive || this.wasFlippingAirborne;
    this.flipActive = false;
    this.flipProgress = 0;
    this.flipAngle = 0;
    this.flipTuck = 0;
    this.wasFlippingAirborne = false;
    if (!hadFlip) return false;

    // Plush inflatable-penguin landing stick: deep chunky squash + triumphant balance wobble!
    const sq = clamp(0.18 + impact * 0.11, 0.18, 0.30);
    this.scaleX = Math.max(this.scaleX, 1 + sq);
    this.scaleY = Math.min(this.scaleY, 1 - sq * 0.84);
    this.washVelY -= 85 + impact * 45;
    this.flipLandMaxDur = 0.40;
    this.flipLandTimer = this.flipLandMaxDur;
    this.kineticTimer = Math.max(this.kineticTimer, 0.42);
    if (world) {
      const theme = getActiveTheme();
      world.spawnDust(this.x, this.y, this.vx * 0.4, 5, theme.umber);
    }
    return true;
  }

  clearFlip() {
    this.flipActive = false;
    this.flipProgress = 0;
    this.flipAngle = 0;
    this.flipTuck = 0;
    this.wasFlippingAirborne = false;
  }

  triggerHop(strength = 1, world = null, audio = null, flipDir = null) {
    const doFlip = flipDir === 1 || flipDir === -1 || flipDir === 'auto';
    if (doFlip) {
      // Ensure enough airtime for a clean, buoyant 360° inflatable-penguin flip
      const effStrength = clamp(strength, 0.72, 1.35);
      const jumpVy = -450 * effStrength;
      const gravity = this.role === 'hero' ? 1240 : this.role === 'builder' ? 1150 : 1100;
      const hangTime = (2 * Math.abs(jumpVy)) / gravity;

      this.shadowY = this.activePlatform ? this.activePlatform.y : (this.groundFloorY ?? this.y);
      this.vy = jumpVy;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.scaleX = 0.82;
      this.scaleY = 1.21;
      this.kineticTimer = Math.max(this.kineticTimer, 0.48);
      this.startFlip(flipDir === 'auto' ? null : flipDir, hangTime * 0.80);
      if (audio) audio.flap(true);
      if (world) {
        const theme = getActiveTheme();
        world.spawnDust(this.x, this.y, this.vx, 5, theme.umber);
      }
      return;
    }

    // Standard cute hop (no flip)
    this.shadowY = this.activePlatform ? this.activePlatform.y : (this.groundFloorY ?? this.y);
    this.vy = -380 * strength;
    this.grounded = false;
    this.coyoteTimer = 0;
    this.scaleX = 0.87;
    this.scaleY = 1.15;
    this.washVelY += 70 * strength;
    this.kineticTimer = Math.max(this.kineticTimer, 0.38);
    if (audio) audio.flap(true);
    if (world) {
      const theme = getActiveTheme();
      world.spawnDust(this.x, this.y, this.vx, 4, theme.umber);
    }
  }

  swingPickaxe(world = null) {
    this.pickaxeTimer = 0.42;
    this.kineticTimer = Math.max(this.kineticTimer, 0.45);
    this.scaleY = 1.07;
    this.scaleX = 0.94;
    if (world) {
      const theme = getActiveTheme();
      const sx = this.x + this.facing * 26 * this.scale;
      const sy = this.y - 40 * this.scale;
      world.spawnDust(sx, sy, this.facing * 45, 4, this.accentColor || theme.ochre);
    }
  }

  flashBidPaddle(duration = 0.95) {
    this.bidPaddleTimer = Math.max(this.bidPaddleTimer, duration);
    this.kineticTimer = Math.max(this.kineticTimer, 0.45);
  }

  triggerForemanWave(callout = '', color = null, dur = 1.35) {
    this.foremanWaveTimer = Math.max(this.foremanWaveTimer, 0.95);
    this.kineticTimer = Math.max(this.kineticTimer, 0.55);
    if (callout) {
      this.foremanCallout = String(callout);
      this.foremanCalloutMaxDur = Math.max(0.6, dur);
      this.foremanCalloutTimer = this.foremanCalloutMaxDur;
      this.foremanCalloutColor = color || null;
    }
  }

  triggerStamp(world = null) {
    this.stampTimer = 0.65;
    this.kineticTimer = Math.max(this.kineticTimer, 0.65);
    this.scaleX = 1.16;
    this.scaleY = 0.84;
    this.washVelY += 85;
    if (world) {
      const theme = getActiveTheme();
      world.spawnDust(this.x + this.facing * 24 * this.scale, this.y - 10, this.facing * 35, 8, theme.plum);
    }
  }

  requestJump() {
    this.jumpBuffer = 0.13;
  }

  // Interactive Hero Penguin update (full platforming physics preserved from penguins/src/penguin.js)
  updateHero(dt, time, input, world, audio) {
    const theme = getActiveTheme();

    let moveDir = 0;
    if (input.left) moveDir -= 1;
    if (input.right) moveDir += 1;

    if (moveDir !== 0) {
      this.targetX = null;
    } else if (this.targetX !== null) {
      const dx = this.targetX - this.x;
      if (Math.abs(dx) > 14) {
        moveDir = Math.sign(dx);
      } else {
        this.targetX = null;
      }
    }

    const wantSlide = input.down && this.grounded && (Math.abs(this.vx) > 55 || moveDir !== 0);
    if (input.downJustPressed && this.grounded && this.activePlatform && Math.abs(this.vx) < 70) {
      this.dropThroughTimer = 0.24;
      this.grounded = false;
      this.activePlatform = null;
      this.y += 4;
      this.vy = 60;
      this.kineticTimer = 0.25;
    }
    this.isSliding = wantSlide;
    this.slideBlend = lerp(this.slideBlend, this.isSliding ? 1 : 0, Math.min(1, dt * 13));

    if (moveDir !== 0 && !this.isSliding) {
      if (moveDir !== this.facing) {
        this.facing = moveDir;
        this.washVelX -= moveDir * 75;
      }
    }

    const maxSpeed = this.isSliding ? 305 : 205;
    const accel = this.grounded ? (this.isSliding ? 340 : 1020) : 650;
    const friction = this.grounded ? (this.isSliding ? 185 : 1140) : 140;

    if (moveDir !== 0) {
      const targetVx = moveDir * maxSpeed;
      if (this.vx < targetVx) this.vx = Math.min(targetVx, this.vx + accel * dt);
      else if (this.vx > targetVx) this.vx = Math.max(targetVx, this.vx - accel * dt);
    } else {
      if (Math.abs(this.vx) <= friction * dt) this.vx = 0;
      else this.vx -= Math.sign(this.vx) * friction * dt;
    }

    if (this.grounded) this.coyoteTimer = 0.11;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.jumpBuffer > 0) this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.dropThroughTimer > 0) this.dropThroughTimer = Math.max(0, this.dropThroughTimer - dt);

    if (this.jumpBuffer > 0 && this.coyoteTimer > 0) {
      const forwardSpeed = this.vx * this.facing;
      const isRunning = Math.abs(this.vx) > 60;
      // Keep acrobatic 360° flips rare & special (~22% standing backflip, ~35% running frontflip)
      const doFlip = Math.random() < (isRunning ? 0.35 : 0.22);
      const jumpVy = doFlip ? -545 : -515;
      const hangTime = (2 * Math.abs(jumpVy)) / 1240;
      this.shadowY = this.activePlatform ? this.activePlatform.y : world.groundY;
      this.vy = jumpVy;
      this.grounded = false;
      this.activePlatform = null;
      this.coyoteTimer = 0;
      this.jumpBuffer = 0;
      this.isSliding = false;
      this.scaleX = doFlip ? 0.82 : 0.86;
      this.scaleY = doFlip ? 1.22 : 1.16;
      this.kineticTimer = doFlip ? 0.52 : 0.4;
      if (doFlip) {
        const dir = isRunning ? (forwardSpeed >= 0 ? 1 : -1) : -1;
        this.startFlip(dir, hangTime * 0.74);
      } else {
        this.washVelY += 80;
      }
      if (audio) audio.flap(true);
      if (world) world.spawnDust(this.x, this.y, this.vx, doFlip ? 6 : 5, theme.umber);
    }

    // Allow holding Jump to flap-glide smoothly once the 360° flip opens out!
    const flipReadyForGlide = !this.flipActive || this.flipProgress >= 0.78;
    this.isGliding = !this.grounded && input.jumpHeld && this.vy > 15 && flipReadyForGlide;
    const gravity = this.isGliding ? 320 : 1240;
    const maxFall = this.isGliding ? 130 : 760;
    this.vy = Math.min(maxFall, this.vy + gravity * dt);

    if (!this.grounded) {
      const prevFlap = Math.floor(this.flapPhase / Math.PI);
      this.flapPhase += dt * (this.isGliding ? 26 : 15);
      const currFlap = Math.floor(this.flapPhase / Math.PI);
      if (this.isGliding && currFlap !== prevFlap && audio) {
        audio.flap(false);
      }
    } else {
      this.flapPhase = 0;
    }

    const prevY = this.y;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Keep hero inside the left/center quarry meadow zone
    const minX = 32;
    const maxX = Math.max(120, (world.splitX || world.width) - 34);
    if (this.x < minX) {
      this.x = minX;
      if (this.vx < 0) this.vx = 0;
      this.targetX = null;
    } else if (this.x > maxX) {
      this.x = maxX;
      if (this.vx > 0) this.vx = 0;
      this.targetX = null;
    }

    let landedNow = false;
    let landingImpact = 0;
    let landedPlatform = null;

    // Collide with both user-placed platforms AND builder quarry mounds!
    const allPerches = world.getWalkablePlatforms ? world.getWalkablePlatforms() : (world.platforms || []);
    if (this.vy >= 0 && this.dropThroughTimer <= 0) {
      for (const p of allPerches) {
        const halfW = p.width * 0.48;
        if (this.x >= p.x - halfW && this.x <= p.x + halfW) {
          if (prevY <= p.y + 10 && this.y >= p.y) {
            landingImpact = Math.abs(this.vy) / 480;
            this.y = p.y;
            this.vy = 0;
            if (!this.grounded) landedNow = true;
            this.grounded = true;
            this.activePlatform = p;
            landedPlatform = p;
            break;
          }
        }
      }
    }

    if (this.grounded && this.activePlatform) {
      const p = this.activePlatform;
      const halfW = p.width * 0.48;
      if (this.x < p.x - halfW || this.x > p.x + halfW || Math.abs(this.y - p.y) > 14) {
        this.grounded = false;
        this.activePlatform = null;
      }
    }

    if (this.y >= world.groundY) {
      landingImpact = Math.abs(this.vy) / 480;
      this.y = world.groundY;
      this.vy = 0;
      if (!this.grounded) landedNow = true;
      this.grounded = true;
      this.activePlatform = null;
    }

    // Keep contact shadow anchored directly beneath the penguin on the nearest walkable surface
    if (this.grounded) {
      this.shadowY = this.y;
    } else {
      let bestShadowY = world.groundY;
      for (const p of allPerches) {
        const halfW = p.width * 0.48;
        if (this.x >= p.x - halfW && this.x <= p.x + halfW && p.y >= this.y - 4 && p.y < bestShadowY) {
          bestShadowY = p.y;
        }
      }
      this.shadowY = bestShadowY;
    }

    if (landedNow) {
      const stuckFlip = this.finishFlipLanding(Math.max(0.45, landingImpact), world);
      if (landingImpact > 0.14 || stuckFlip) {
        const sq = Math.min(0.26, Math.max(stuckFlip ? 0.22 : 0, landingImpact * 0.22));
        this.scaleX = Math.max(this.scaleX, 1 + sq);
        this.scaleY = Math.min(this.scaleY, 1 - sq * 0.85);
        this.washVelY -= landingImpact * 95;
        this.kineticTimer = Math.max(this.kineticTimer, 0.38);
        if (audio) audio.land(Math.max(landingImpact, stuckFlip ? 0.85 : 0));
        if (world) {
          world.spawnDust(this.x, this.y, this.vx, 6, theme.umber);
          if (landedPlatform) {
            world.nudgePlatform(landedPlatform, Math.max(landingImpact, 0.7));
            world.spawnBloom(this.x, this.y, theme.ochre, 28);
          }
        }
      }
    }

    const speedRatio = clamp(Math.abs(this.vx) / 185, 0, 1.2);
    const walkingNow = this.grounded && !this.isSliding && Math.abs(this.vx) > 8;
    this.moveBlend = lerp(this.moveBlend, walkingNow ? clamp(speedRatio, 0.25, 1) : 0, Math.min(1, dt * 12));

    if (walkingNow) {
      this.walkPhase += Math.abs(this.vx) * dt * 0.088;
      const halfStep = Math.floor(this.walkPhase / Math.PI);
      if (halfStep !== this.lastStepHalf) {
        this.lastStepHalf = halfStep;
        if (audio) audio.step(halfStep % 2 === 0 ? 0 : 1, speedRatio);
        if (world && speedRatio > 0.3) {
          world.spawnDust(this.x - this.facing * 4, this.y, -this.vx * 0.4, 2, theme.umber);
        }
      }
    } else if (this.grounded) {
      const nearest = Math.round(this.walkPhase / Math.PI) * Math.PI;
      this.walkPhase = lerp(this.walkPhase, nearest, Math.min(1, dt * 8));
    }

    if (this.isSliding && Math.abs(this.vx) > 90 && Math.random() < dt * 16 && world) {
      world.spawnDust(this.x - this.facing * 18 * this.scale, this.y, -this.vx * 0.5, 1, theme.ochre);
    }

    if (world) {
      world.disturbReeds(this.x, this.y - 42 * this.scale, this.vx, this.vy, audio);
    }

    this.#updateSpringsAndTimers(dt, time);
  }

  // Autonomous update for Mempool Tx, Builder, and Crew penguins
  updateAutonomous(dt, time, world, audio = null) {
    const theme = getActiveTheme();

    if (this.role === 'tx') {
      const isMev = this.txKind === 'mev';
      const isSwap = this.txKind === 'swap';
      const isPoison = this.txKind === 'poison';

      this.isSliding = isMev && this.grounded && Math.abs(this.vx) > 65;
      this.slideBlend = lerp(this.slideBlend, this.isSliding ? 1 : 0, Math.min(1, dt * 11));

      if (this.targetX !== null) {
        const dx = this.targetX - this.x;
        if (Math.abs(dx) > 10) {
          const dir = Math.sign(dx);
          this.facing = dir;
          // Suspicious poison penguins jitter-step slightly as they sneak across the meadow
          const sneakMod = isPoison ? (0.72 + Math.abs(Math.sin(time * 9 + this.seed)) * 0.52) : 1;
          const desiredVx = dir * this.cruiseSpeed * sneakMod;
          this.vx = lerp(this.vx, desiredVx, Math.min(1, dt * 6));
        } else {
          this.vx = lerp(this.vx, 0, Math.min(1, dt * 10));
        }
      }

      // SWAP penguins briskly hop through the reeds (with a rare 12% tucked frontflip!)
      if (isSwap && this.grounded && Math.abs(this.vx) > 40) {
        this.hopCooldown -= dt;
        if (this.hopCooldown <= 0) {
          const doFlip = Math.random() < 0.12;
          const jumpVy = doFlip ? (-360 - Math.random() * 50) : (-255 - Math.random() * 55);
          this.shadowY = this.groundFloorY ?? world.groundY;
          this.vy = jumpVy;
          this.grounded = false;
          this.scaleX = doFlip ? 0.83 : 0.88;
          this.scaleY = doFlip ? 1.19 : 1.14;
          if (doFlip) {
            const hangTime = (2 * Math.abs(jumpVy)) / 1100;
            this.startFlip(1, hangTime * 0.80);
          }
          this.hopCooldown = 0.85 + Math.random() * 0.95;
        }
      }

      // Poison penguins emit tiny suspicious red smoke flecks
      if (isPoison && Math.random() < dt * 4.5 && world) {
        world.spawnDust(this.x + this.facing * 18 * this.scale, this.y - 34 * this.scale, -this.vx * 0.15, 1, theme.vermilion);
      }

      // Gravity & ground settle
      if (!this.grounded) {
        this.vy = Math.min(620, this.vy + 1100 * dt);
        this.flapPhase += dt * 16;
      } else {
        this.flapPhase = 0;
      }

      const prevY = this.y;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Let hopping tx penguins occasionally bounce off user-placed sandbox mounds (rare flip!)
      if (this.vy > 0 && world && world.platforms) {
        for (const p of world.platforms) {
          const hw = p.width * 0.45;
          if (this.x >= p.x - hw && this.x <= p.x + hw && prevY <= p.y + 8 && this.y >= p.y) {
            const doFlip = Math.random() < 0.28;
            this.y = p.y;
            this.vy = doFlip ? -340 : -220;
            if (doFlip) this.startFlip(1, 0.50);
            world.nudgePlatform(p, doFlip ? 0.65 : 0.55);
            break;
          }
        }
      }

      const floorY = this.groundFloorY ?? world.groundY;
      this.shadowY = floorY;
      if (this.y >= floorY) {
        if (!this.grounded) {
          const stuckFlip = this.finishFlipLanding(Math.abs(this.vy) / 420, world);
          if (!stuckFlip && this.vy > 110) {
            this.scaleX = 1.12;
            this.scaleY = 0.89;
          }
        }
        this.y = floorY;
        this.vy = 0;
        this.grounded = true;
      }

      // MEV belly-slide sparks
      if (this.isSliding && Math.random() < dt * 15 && world) {
        world.spawnDust(this.x - this.facing * 14 * this.scale, this.y, -this.vx * 0.35, 1, theme.tangerine);
      }

      // Brush swaying ochre reeds as mempool penguins pass!
      if (world && Math.abs(this.vx) > 35) {
        world.disturbReeds(this.x, this.y - 34 * this.scale, this.vx * 0.65, this.vy, null);
      }
    } else if (this.role === 'builder') {
      // Builder penguins stay perched on their quarry mound, backflipping & swinging pickaxe
      const perchY = this.activePlatform ? this.activePlatform.y : world.groundY;
      this.shadowY = perchY;
      if (!this.grounded) {
        this.vy = Math.min(620, this.vy + 1150 * dt);
        this.flapPhase += dt * 18;
        this.y += this.vy * dt;
        if (this.y >= perchY) {
          this.y = perchY;
          const impact = Math.abs(this.vy) / 420;
          this.vy = 0;
          this.grounded = true;
          const stuckFlip = this.finishFlipLanding(impact, world);
          if (!stuckFlip) {
            this.scaleX = 1.14;
            this.scaleY = 0.88;
          }
          if (this.activePlatform && world) {
            world.nudgePlatform(this.activePlatform, stuckFlip ? 0.78 : 0.55);
          }
        }
      } else if (this.activePlatform) {
        this.y = this.activePlatform.y;
      }
      this.slideBlend = lerp(this.slideBlend, 0, Math.min(1, dt * 10));
    } else if (this.role === 'crew') {
      // Crew penguins (proposer stamp penguin & block haulers)
      const floorY = this.anchorY ?? world.groundY;
      this.shadowY = floorY;
      if (!this.kinematic) {
        if (!this.grounded) {
          this.vy = Math.min(620, this.vy + 1200 * dt);
          this.flapPhase += dt * 17;
          this.y += this.vy * dt;
          if (this.y >= floorY) {
            this.y = floorY;
            const impact = Math.abs(this.vy) / 420;
            this.vy = 0;
            this.grounded = true;
            const stuckFlip = this.finishFlipLanding(impact, world);
            if (!stuckFlip) {
              this.scaleX = 1.15;
              this.scaleY = 0.86;
            }
          }
        }
        this.x += this.vx * dt;
      } else if (!this.grounded) {
        this.flapPhase += dt * 18;
      } else {
        this.flapPhase = 0;
      }
      this.slideBlend = lerp(this.slideBlend, 0, Math.min(1, dt * 10));
    }

    // Waddle cycle from horizontal velocity or strenuous heave effort
    const effectiveSpeed = Math.max(Math.abs(this.vx), this.heaveEffort * 185);
    const speedRatio = clamp(effectiveSpeed / 145, 0, 1.35);
    const walkingNow = this.grounded && !this.isSliding && effectiveSpeed > 6;
    this.moveBlend = lerp(this.moveBlend, walkingNow ? clamp(speedRatio, 0.30, 1) : 0, Math.min(1, dt * 13));

    if (walkingNow) {
      this.walkPhase += effectiveSpeed * dt * (0.092 / Math.max(0.55, this.scale));
    } else if (this.grounded) {
      const nearest = Math.round(this.walkPhase / Math.PI) * Math.PI;
      this.walkPhase = lerp(this.walkPhase, nearest, Math.min(1, dt * 7));
    }

    // Prop timers
    if (this.pickaxeTimer > 0) {
      this.pickaxeTimer = Math.max(0, this.pickaxeTimer - dt);
      this.pickaxePhase = 1 - this.pickaxeTimer / 0.42;
    } else {
      this.pickaxePhase = 0;
    }
    if (this.bidPaddleTimer > 0) {
      this.bidPaddleTimer = Math.max(0, this.bidPaddleTimer - dt);
    }
    if (this.stampTimer > 0) {
      this.stampTimer = Math.max(0, this.stampTimer - dt);
    }

    this.#updateSpringsAndTimers(dt, time);
  }

  #updateSpringsAndTimers(dt, time) {
    // Advance physics-driven 360° aerial flip (kinematic crew sets flipProgress directly)
    if (!this.kinematic) {
      if (this.flipActive) {
        if (this.grounded) {
          this.clearFlip();
        } else {
          this.flipProgress = Math.min(1, this.flipProgress + dt / Math.max(0.28, this.flipDuration));
          this.flipAngle = this.flipDir * flipEase(this.flipProgress) * Math.PI * 2;
          this.flipTuck = Math.sin(this.flipProgress * Math.PI);
          if (this.flipProgress >= 1) {
            this.flipActive = false;
            this.flipAngle = 0;
            this.flipTuck = 0;
          }
        }
      } else if (this.flipTuck > 0.001) {
        this.flipTuck = lerp(this.flipTuck, 0, Math.min(1, dt * 18));
        this.flipAngle = lerp(this.flipAngle, 0, Math.min(1, dt * 18));
      }
    }
    if (this.flipLandTimer > 0) {
      this.flipLandTimer = Math.max(0, this.flipLandTimer - dt);
    }

    // Elastic squash/stretch (k=220, d=16)
    const kScale = 220;
    const dScale = 16;
    this.scaleVelX += (-kScale * (this.scaleX - 1) - dScale * this.scaleVelX) * dt;
    this.scaleVelY += (-kScale * (this.scaleY - 1) - dScale * this.scaleVelY) * dt;
    this.scaleX += this.scaleVelX * dt;
    this.scaleY += this.scaleVelY * dt;
    this.visualScaleX = lerp(this.visualScaleX, this.facing, Math.min(1, dt * 18));

    // Kinetic watercolor wash lag spring (k=120, d=13)
    const restLagX = -2.4 * this.facing;
    const restLagY = 1.5;
    const targetLagX = this.enableWashLag
      ? restLagX + clamp(-this.vx * 0.022, -6.5, 6.5)
      : 0;
    const targetLagY = this.enableWashLag
      ? restLagY + clamp(-this.vy * 0.011, -5.5, 5.5)
      : 0;

    this.washVelX += (120 * (targetLagX - this.washLagX) - 13 * this.washVelX) * dt;
    this.washVelY += (120 * (targetLagY - this.washLagY) - 13 * this.washVelY) * dt;
    this.washLagX += this.washVelX * dt;
    this.washLagY += this.washVelY * dt;

    // Kinetic line boil window (serene at rest, 8fps boil ONLY during motion/stress)
    const isMoving =
      Math.abs(this.vx) > 12 ||
      !this.grounded ||
      this.flipActive ||
      this.flipLandTimer > 0 ||
      this.isSliding ||
      this.chirpTimer > 0 ||
      this.pickaxeTimer > 0 ||
      this.foremanWaveTimer > 0 ||
      this.stampTimer > 0 ||
      this.heaveEffort > 0.1;

    if (this.foremanWaveTimer > 0) {
      this.foremanWaveTimer = Math.max(0, this.foremanWaveTimer - dt);
    }
    if (this.foremanCalloutTimer > 0) {
      this.foremanCalloutTimer = Math.max(0, this.foremanCalloutTimer - dt);
      if (this.foremanCalloutTimer <= 0) {
        this.foremanCallout = '';
        this.foremanCalloutColor = null;
      }
    }

    if (isMoving) {
      this.kineticTimer = Math.max(this.kineticTimer, 0.18);
      this.idleTimer = 0;
      this.targetHeadTilt = 0;
    } else {
      this.kineticTimer = Math.max(0, this.kineticTimer - dt);
      this.idleTimer += dt;
      if (this.idleTimer > 2.2 && Math.sin(time * 0.7 + this.seed) > 0.75) {
        this.targetHeadTilt = 0.075;
      } else {
        this.targetHeadTilt = 0;
      }
    }
    this.headTilt = lerp(this.headTilt, this.targetHeadTilt, Math.min(1, dt * 6));

    if (this.chirpTimer > 0) this.chirpTimer = Math.max(0, this.chirpTimer - dt);
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      if (this.isBlinking) {
        this.isBlinking = false;
        this.blinkTimer = 2.1 + Math.random() * 3.4;
      } else {
        this.isBlinking = true;
        this.blinkTimer = 0.13;
      }
    }
  }

  draw(ctx, time) {
    const dimFactor = this.dimmed ? 0.22 : 1;
    const alpha = this.fadeAlpha * this.opacityOverride * dimFactor;
    if (alpha <= 0.02) return;

    const theme = getActiveTheme();
    const txStyle = this.role === 'tx' ? getTxKindStyle(this.txKind) : null;
    const isCompact = this.lod === 'compact';
    const platBounce = this.activePlatform ? (this.activePlatform.bounce || 0) : 0;
    const drawY = this.y + platBounce;

    const boilFrame = (this.enableLineBoil && (this.kineticTimer > 0.01 || (this.role === 'tx' && this.txKind === 'poison')))
      ? Math.floor(time * 8 + this.seed) % 3
      : 0;

    // Waddle kinematics (suspicious twitchy posture for poison penguins!)
    const isPoison = this.role === 'tx' && this.txKind === 'poison';
    const poisonTwitch = isPoison ? Math.sin(time * 18 + this.seed) * 0.08 : 0;
    const sinW = Math.sin(this.walkPhase);
    const waddleBob = -Math.abs(sinW) * (isPoison ? 6.4 : 5.2) * this.moveBlend;
    const breath = (1 - this.moveBlend) * Math.sin(time * 2.2 + this.seed) * 1.1;
    const waddleRoll = sinW * (isPoison ? 0.18 : 0.13) * this.moveBlend + poisonTwitch;
    const speedLean = clamp(this.vx * this.facing * 0.00055, -0.08, 0.14);
    const airTilt = (!this.grounded && !this.flipActive) ? clamp(this.vy * 0.00032, -0.18, 0.22) : 0;
    const heaveLean = this.heaveEffort * 0.26;
    const landFrac = this.flipLandTimer > 0 ? clamp(this.flipLandTimer / Math.max(0.1, this.flipLandMaxDur), 0, 1) : 0;
    const landU = 1 - landFrac;
    // Cheeky inflatable-suit balance catch wobble right after sticking a flip!
    const flipLandWobble = landFrac > 0
      ? Math.sin(landU * Math.PI * 2.2) * landFrac * 0.19 * this.flipLandDir
      : 0;
    const slidePitch = this.slideBlend * 1.24;
    const totalPitch = (waddleRoll + speedLean + airTilt + this.headTilt + heaveLean + flipLandWobble) * (1 - this.slideBlend * 0.85) + slidePitch;

    const bodyOffsetX = -22 * this.slideBlend;
    const bodyOffsetY = (waddleBob + breath) * (1 - this.slideBlend) - 10 * this.slideBlend;
    const cosP = Math.cos(totalPitch);
    const sinP = Math.sin(totalPitch);
    const bodyToChar = (bx, by) => ({
      x: bodyOffsetX + bx * cosP - by * sinP,
      y: bodyOffsetY + bx * sinP + by * cosP,
    });

    // Resolve pigment palette for this penguin
    let backWash = this.washColor || theme.taupe;
    let backWashDeep = this.washDeepColor || theme.taupeDeep;
    if (this.role === 'tx') {
      if (this.txKind === 'mev') {
        backWash = theme.tangerine;
        backWashDeep = theme.vermilion;
      } else if (this.txKind === 'blob') {
        backWash = theme.cobalt;
        backWashDeep = theme.taupeDeep;
      } else if (this.txKind === 'whale') {
        backWash = theme.gold;
        backWashDeep = theme.plum;
      } else if (this.txKind === 'poison') {
        backWash = theme.wing;
        backWashDeep = theme.vermilion;
      }
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    // Optional luminous halo / spotlight highlight ring behind Whale / Blob / Poison / Spotlighted / Hovered penguins
    if (this.spotlighted && !this.dimmed) {
      ctx.save();
      ctx.translate(this.x, drawY - 46 * this.scale);
      const ringColor = txStyle?.color || theme.ochre;
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = alpha * (0.68 + Math.sin(time * 5 + this.seed) * 0.2);
      ctx.beginPath();
      ctx.arc(0, 0, 40 * this.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.globalAlpha = alpha * 0.45;
      ctx.beginPath();
      ctx.arc(0, 0, 47 * this.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (this.role === 'tx' && (this.txKind === 'whale' || this.txKind === 'blob' || this.txKind === 'poison')) {
      const haloR = (this.txKind === 'whale' ? 43 : this.txKind === 'poison' ? 35 : 35) * this.scale;
      const haloColor =
        this.txKind === 'whale' ? theme.gold :
        this.txKind === 'poison' ? theme.vermilion :
        theme.cobalt;
      ctx.save();
      ctx.translate(this.x, drawY - 46 * this.scale);
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = this.txKind === 'poison' ? 1.45 : 1.25;
      ctx.globalAlpha = alpha * (0.45 + Math.sin(time * 4.5 + this.seed) * 0.16);
      ctx.setLineDash(this.txKind === 'poison' ? [2, 3] : [4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (this.hovered || this.selected) {
      ctx.save();
      ctx.translate(this.x, drawY - 46 * this.scale);
      ctx.strokeStyle = txStyle?.color || this.accentColor || theme.ochre;
      ctx.lineWidth = 1.45;
      ctx.globalAlpha = alpha * 0.85;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 38 * this.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Soft contact shadow anchored on the ground/mound beneath the penguin (shrinks & softens with flip altitude!)
    const shadowBaseY = this.grounded
      ? drawY
      : Math.max(drawY, (this.shadowY ?? drawY) + (this.activePlatform ? (this.activePlatform.bounce || 0) : 0));
    const groundDist = Math.max(0, shadowBaseY - drawY);
    const altShadowScale = clamp(1 - groundDist * 0.0042, 0.44, 1);
    const shadowAlpha = clamp(0.22 - groundDist * 0.0014, 0.05, 0.22) * alpha;
    ctx.save();
    ctx.translate(this.x + this.facing * 6 * this.slideBlend * this.scale, shadowBaseY + 2);
    ctx.scale((1.15 + this.slideBlend * 0.95) * altShadowScale * this.scale, 0.32 * altShadowScale * this.scale);
    ctx.fillStyle = theme.shadowColor;
    ctx.globalAlpha = shadowAlpha;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Character root transform
    ctx.save();
    ctx.translate(this.x, drawY);
    const flipSign = this.visualScaleX >= 0 ? 1 : -1;
    const flipMag = Math.max(0.18, Math.abs(this.visualScaleX));
    ctx.scale(flipSign * flipMag * this.scaleX * this.scale, this.scaleY * this.scale);

    const localLagX = this.washLagX * flipSign;
    const localLagY = this.washLagY;

    // Subtle hand-inked kinetic motion-arc swoosh behind mid-flip penguin (1 fast stroked arc!)
    const tuck = this.flipTuck;
    if (tuck > 0.16 && !isCompact) {
      ctx.save();
      ctx.translate(0, FLIP_PIVOT_Y);
      const leadA = this.flipAngle - Math.PI * 0.5;
      const tailSpan = 0.85 * tuck;
      const a0 = this.flipDir > 0 ? leadA - tailSpan : leadA;
      const a1 = this.flipDir > 0 ? leadA : leadA + tailSpan;
      ctx.strokeStyle = theme.ink;
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = alpha * tuck * 0.28;
      ctx.beginPath();
      ctx.arc(0, 0, 46, a0, a1);
      ctx.stroke();
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = alpha * tuck * 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, 53, a0 + 0.12 * this.flipDir, a1 - 0.08 * this.flipDir);
      ctx.stroke();
      ctx.restore();
    }

    // Center-of-mass 360° flip rotation & chubby inflatable-suit tuck (wraps feet + body together!)
    const isFlippingDraw = Math.abs(this.flipAngle) > 0.0005 || tuck > 0.001;
    if (isFlippingDraw) {
      ctx.save();
      ctx.translate(0, FLIP_PIVOT_Y);
      ctx.rotate(this.flipAngle);
      ctx.scale(1 + tuck * 0.13, 1 - tuck * 0.13);
      ctx.translate(0, -FLIP_PIVOT_Y);
    }

    // 1. FEET
    const computeFoot = (phaseOffset, hipLocalX) => {
      const hip = bodyToChar(hipLocalX, -13);
      if (!this.grounded) {
        if (tuck > 0.04) {
          // Tuck little feet neatly up under the round belly during 360° flip, snap down before touchdown!
          const kick = Math.sin(this.flipProgress * Math.PI * 2 + phaseOffset) * 2.4 * tuck;
          const tuckedAnkle = bodyToChar(
            hipLocalX + this.flipDir * 4.5 * tuck + kick * 0.4,
            lerp(0, -10.5, tuck)
          );
          return {
            hipX: hip.x,
            hipY: hip.y,
            x: tuckedAnkle.x,
            y: tuckedAnkle.y,
            angle: totalPitch + (this.flipDir > 0 ? 0.62 : -0.48) * tuck,
          };
        }
        const dangle = Math.sin(this.flapPhase + phaseOffset) * 3.5;
        const airAnkle = bodyToChar(hipLocalX - 2 + dangle, 0);
        return {
          hipX: hip.x,
          hipY: hip.y,
          x: airAnkle.x,
          y: airAnkle.y + Math.abs(dangle) * 0.35,
          angle: totalPitch + 0.28,
        };
      }
      const p = this.walkPhase + phaseOffset;
      const stride = 12.5 * this.moveBlend;
      const lift = Math.max(0, -Math.sin(p)) * 10.5 * this.moveBlend;
      const walkX = hipLocalX + Math.cos(p) * stride;
      const walkY = -lift;
      const walkAngle = Math.max(0, -Math.sin(p)) * -0.26 * this.moveBlend;

      if (this.slideBlend <= 0.001) {
        return { hipX: hip.x, hipY: hip.y, x: walkX, y: walkY, angle: walkAngle };
      }
      const flutter = Math.sin(time * 16 + phaseOffset) * 2.8 * clamp(Math.abs(this.vx) / 180, 0.2, 1);
      const slideAnkle = bodyToChar(hipLocalX - 3 + flutter * 0.5, 2.5 + flutter);
      return {
        hipX: hip.x,
        hipY: hip.y,
        x: lerp(walkX, slideAnkle.x, this.slideBlend),
        y: lerp(walkY, Math.min(-1.5, slideAnkle.y), this.slideBlend),
        angle: lerp(walkAngle, totalPitch + 0.32 + flutter * 0.04, this.slideBlend),
      };
    };

    const farFoot = computeFoot(Math.PI, 6);
    const nearFoot = computeFoot(0, -5);
    this.#drawFoot(ctx, farFoot, boilFrame, this.seed + 201, 0.78, theme, isCompact);

    // 2. BODY TRANSFORM
    ctx.save();
    ctx.translate(bodyOffsetX, bodyOffsetY);
    ctx.rotate(totalPitch);

    // Wing angles
    const pickSwing = this.pickaxeTimer > 0
      ? Math.sin(this.pickaxePhase * Math.PI) * -1.35 + Math.sin(this.pickaxePhase * Math.PI * 2) * 0.45
      : 0;
    const stampSwing = this.stampRaise > 0.02
      ? -1.25 * this.stampRaise
      : this.stampTimer > 0
        ? (this.stampTimer > 0.42 ? -0.95 : 0.56)
        : 0;

    const foremanWave = this.role === 'hero' && this.foremanWaveTimer > 0
      ? -0.92 + Math.sin(time * 18 + this.seed) * 0.34
      : 0;

    // Post-flip "ta-da! stuck the landing!" flipper flare
    const landFlareFar = landFrac > 0 ? -0.92 * Math.sin(landFrac * Math.PI * 0.85) : 0;
    const landFlareNear = landFrac > 0 ? -0.82 * Math.sin(landFrac * Math.PI * 0.85) : 0;

    // Dynamic mid-flip flipper choreography: fling wide on takeoff, sweep tight in tuck, flare to spot landing!
    const flipFarWing = tuck > 0.04
      ? lerp(-1.18, -0.52 + this.flipDir * 0.28, tuck) + Math.sin(this.flipProgress * Math.PI * 3) * 0.24
      : null;
    const flipNearWing = tuck > 0.04
      ? lerp(-1.12, -0.45 - this.flipDir * 0.22, tuck) - Math.sin(this.flipProgress * Math.PI * 3) * 0.22
      : null;

    const farWingAngle = flipFarWing !== null && this.stampRaise < 0.05 && this.foremanWaveTimer <= 0
      ? flipFarWing
      : !this.grounded && this.stampRaise < 0.05 && this.foremanWaveTimer <= 0
        ? -0.85 + Math.sin(this.flapPhase) * 0.78
        : this.isSliding
          ? -0.45
          : this.heaveEffort > 0.1
            ? -0.68 - Math.sin(time * 14) * 0.10
            : -0.05 + sinW * 0.28 * this.moveBlend + Math.sin(time * 2.2 + this.seed) * 0.04 + pickSwing * 0.8 + stampSwing + foremanWave + landFlareFar;

    const nearWingAngle = flipNearWing !== null
      ? flipNearWing
      : !this.grounded && this.stampRaise < 0.05
        ? -0.95 + Math.sin(this.flapPhase + 0.35) * 0.85
        : this.isSliding
          ? 0.32
          : this.heaveEffort > 0.1
            ? -0.58 + Math.sin(time * 14) * 0.08
            : 0.06 - sinW * 0.24 * this.moveBlend + (this.chirpTimer > 0 ? -0.28 : 0) + pickSwing * 0.55 + landFlareNear;

    // Avoid GPU `multiply` pipeline flushes on the ~12-20 moving mempool tx penguins
    // while preserving lush `multiply` wash blending on Hero/Foreman, Builders, and Crew!
    const useMultiply = this.role === 'tx' ? false : null;

    // 2a. FAR FLIPPER
    const farWingPivot = { x: 16, y: -56 };
    const farWingBase = FAR_WING_RAW.map((pt) => rotatePt(pt, farWingPivot.x, farWingPivot.y, farWingAngle));
    drawWashShape(ctx, farWingBase, {
      color: backWashDeep,
      deepColor: theme.wing,
      alpha: this.role === 'tx' ? 0.85 : 0.82,
      offsetX: localLagX * 0.9,
      offsetY: localLagY * 0.9,
      wobble: isCompact ? 0.65 : 1.0,
      step: isCompact ? 11 : 7,
      seed: this.seed + 31,
      boilFrame,
      fast: isCompact,
      edgeBleed: !isCompact,
      multiply: useMultiply,
    });
    drawInkPath(ctx, farWingBase, {
      closed: true,
      color: theme.ink,
      lineWidth: isCompact ? 1.5 : 1.35,
      wobble: isCompact ? 0.4 : 0.65,
      step: isCompact ? 10 : 6,
      seed: this.seed + 32,
      boilFrame,
    });

    // Optional Builder Pickaxe, Proposer Wax Stamp, or Foreman Signal Paddle held in far flipper
    if (this.role === 'builder') {
      this.#drawPickaxe(ctx, farWingPivot, farWingAngle, theme);
    } else if (this.role === 'crew' && this.crewType === 'proposer') {
      this.#drawWaxStamp(ctx, farWingPivot, farWingAngle, theme);
    } else if (this.role === 'hero') {
      this.#drawForemanPaddle(ctx, farWingPivot, farWingAngle, theme);
    }

    // 2b. OPAQUE BELLY MASK
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(BODY_PTS[0].x, BODY_PTS[0].y);
    for (let i = 0; i < BODY_PTS.length; i++) {
      const curr = BODY_PTS[i];
      const next = BODY_PTS[(i + 1) % BODY_PTS.length];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    ctx.closePath();
    ctx.fillStyle = theme.belly;
    ctx.fill();
    ctx.restore();

    // 2c. MISREGISTERED GOUACHE BACK & HEAD WASH
    drawWashShape(ctx, TAUPE_WASH_PTS, {
      color: backWash,
      deepColor: backWashDeep,
      alpha: this.role === 'tx' ? (theme.isDark ? 0.86 : 0.82) : (theme.isDark ? 0.86 : 0.78),
      offsetX: localLagX,
      offsetY: localLagY,
      wobble: isCompact ? 1.0 : 1.5,
      step: isCompact ? 11 : 7,
      seed: this.seed + 11,
      boilFrame,
      fast: isCompact,
      edgeBleed: !isCompact,
      multiply: useMultiply,
    });

    // Crown shade glaze (full LOD)
    if (!isCompact) {
      drawWashShape(ctx, CROWN_SHADE_PTS, {
        color: backWashDeep,
        alpha: 0.25,
        offsetX: localLagX * 1.1,
        offsetY: localLagY * 1.1,
        wobble: 1.2,
        seed: this.seed + 19,
        boilFrame,
        edgeBleed: false,
        multiply: useMultiply,
      });
    }

    // 2d. BODY KEYLINE
    drawInkPath(ctx, BODY_PTS, {
      closed: true,
      color: theme.ink,
      lineWidth: isCompact ? 1.7 : 1.5,
      alpha: 0.94,
      wobble: isCompact ? 0.55 : 0.85,
      step: isCompact ? 10 : 6,
      seed: this.seed + 14,
      boilFrame,
      doublePass: !isCompact,
    });

    // Role accessories on neck/head (per-tx-kind expressive gear, builder hard-hat, crew visor)
    if (this.role === 'tx') {
      if (this.txKind === 'swap') {
        this.#drawScarf(ctx, time, txStyle?.color || theme.cobalt, theme);
      } else if (this.txKind === 'poison') {
        this.#drawBanditMask(ctx, theme);
      } else if (this.txKind === 'exchange') {
        this.#drawCourierCap(ctx, txStyle?.color || theme.gold, theme);
      } else if (this.txKind === 'approval') {
        this.#drawClerkBeret(ctx, txStyle?.color || theme.plum, theme);
      } else if (this.txKind === 'token') {
        this.#drawTokenSash(ctx, txStyle?.color || theme.verdigris, theme);
      } else if (this.txKind === 'deploy') {
        this.#drawArchitectCap(ctx, theme);
      }
    } else if (this.role === 'builder') {
      this.#drawBuilderCollarAndHat(ctx, this.accentColor || theme.ochre, theme, boilFrame);
    } else if (this.role === 'crew') {
      this.#drawCrewCap(ctx, this.crewType === 'proposer' ? theme.plum : theme.umber, theme, boilFrame);
    } else if (this.role === 'hero') {
      this.#drawForemanCap(ctx, theme, boilFrame);
    }

    // 2e. NEAR FLIPPER + HAND HATCHING
    const nearWingPivot = { x: -3, y: -62 };
    const nearWingBase = NEAR_WING_RAW.map((pt) => rotatePt(pt, nearWingPivot.x, nearWingPivot.y, nearWingAngle));
    drawWashShape(ctx, nearWingBase, {
      color: theme.wing,
      deepColor: theme.wingDeep,
      alpha: this.role === 'tx' ? 0.86 : 0.84,
      offsetX: localLagX * 0.75,
      offsetY: localLagY * 0.75,
      wobble: isCompact ? 0.75 : 1.1,
      step: isCompact ? 11 : 7,
      seed: this.seed + 41,
      boilFrame,
      fast: isCompact,
      edgeBleed: !isCompact,
      multiply: useMultiply,
    });

    // Hand-hatched parallel lines along dark wing (LOD: 9 strokes full, 4 strokes compact)
    const hatchCount = isCompact ? 4 : 9;
    for (let h = 0; h < hatchCount; h++) {
      const frac = (h + 0.5) / hatchCount;
      const xOffset = lerp(-14, 1.5, frac);
      const topY = lerp(-56, -63, Math.sin(frac * Math.PI));
      const botY = lerp(-28, -26, Math.sin(frac * Math.PI));
      const p0 = rotatePt({ x: xOffset + 4.5, y: topY }, nearWingPivot.x, nearWingPivot.y, nearWingAngle);
      const p1 = rotatePt({ x: xOffset - 2.5, y: botY }, nearWingPivot.x, nearWingPivot.y, nearWingAngle);
      drawInkPath(ctx, [p0, p1], {
        color: theme.ink,
        lineWidth: isCompact ? 1.0 : 0.85,
        alpha: 0.78,
        wobble: isCompact ? 0.3 : 0.55,
        step: 10,
        seed: this.seed + 50 + h * 7,
        boilFrame,
      });
    }

    drawInkPath(ctx, nearWingBase, {
      closed: true,
      color: theme.ink,
      lineWidth: isCompact ? 1.5 : 1.35,
      alpha: 0.92,
      wobble: isCompact ? 0.45 : 0.75,
      step: isCompact ? 10 : 6,
      seed: this.seed + 42,
      boilFrame,
    });

    // 2f. POINTED TRIANGULAR BEAK
    const beakOpen = this.chirpTimer > 0
      ? Math.sin((this.chirpTimer / 0.34) * Math.PI) * 0.34
      : (this.carryingOre ? 0.14 : 0);

    const upperBeak = [
      { x: 20, y: -78 },
      { x: 35, y: -71 },
      { x: 21, y: -71 },
    ].map((pt) => rotatePt(pt, 21, -72, -beakOpen));

    const lowerBeak = [
      { x: 21, y: -71 },
      { x: 33, y: -70 },
      { x: 20, y: -66 },
    ].map((pt) => rotatePt(pt, 21, -70, beakOpen * 0.85));

    ctx.save();
    ctx.fillStyle = theme.ink;
    ctx.globalAlpha = 0.96;
    for (const tri of [upperBeak, lowerBeak]) {
      ctx.beginPath();
      ctx.moveTo(tri[0].x, tri[0].y);
      ctx.lineTo(tri[1].x, tri[1].y);
      ctx.lineTo(tri[2].x, tri[2].y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Transaction Ore Nugget / Crystal carried in beak for Mempool Penguins
    if (this.role === 'tx' && this.carryingOre && !this.oreDelivered) {
      this.#drawCarriedOre(ctx, time, theme);
    }

    // 2g. PINPRICK EYE
    const eyeX = 14.5;
    const eyeY = -75.5;
    if (this.isBlinking) {
      drawInkPath(ctx, [
        { x: eyeX - 3.2, y: eyeY },
        { x: eyeX, y: eyeY + 1.4 },
        { x: eyeX + 3.2, y: eyeY - 0.3 },
      ], {
        color: theme.ink,
        lineWidth: 1.4,
        wobble: 0.25,
        seed: this.seed + 77,
        boilFrame,
      });
    } else {
      ctx.save();
      ctx.fillStyle = theme.belly;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 4.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.ink;
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.arc(eyeX + 0.3, eyeY, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore(); // end body pitch/bob transform

    // 3. NEAR FOOT
    this.#drawFoot(ctx, nearFoot, boilFrame, this.seed + 211, 0.95, theme, isCompact);

    if (isFlippingDraw) {
      ctx.restore(); // end center-of-mass flip transform
    }

    ctx.restore();

    // 4. Optional Builder Auction Paddle ("BID ↑") raised cleanly above hard-hat during new high bids!
    if (this.role === 'builder' && this.bidPaddleTimer > 0.02) {
      const pFrac = clamp(this.bidPaddleTimer / 0.95, 0, 1);
      const popLift = Math.sin(Math.min(1, (1 - pFrac) * 4) * Math.PI * 0.5) * 8;
      const paddleAlpha = alpha * clamp(pFrac * 2.2, 0, 1);
      const px = this.x - 2;
      const py = drawY - 114 * this.scale - popLift;
      drawStenciledTag(ctx, px, py, 'BID ↑', {
        align: 'center',
        fontSize: 8,
        bg: this.accentColor || theme.gold,
        fg: '#FAF6EC',
        borderColor: theme.ink,
        chamfer: 2,
        paddingX: 4.5,
        paddingY: 1.5,
        alpha: paddleAlpha,
      });
    }

    ctx.restore();
  }

  // Transient clamped archival micro-callout pill above the Quarry Foreman / Auctioneer Penguin!
  drawForemanCallout(ctx, maxX = null) {
    if (this.role !== 'hero' || !this.foremanCallout || this.foremanCalloutTimer <= 0.01) return;
    const theme = getActiveTheme();
    const frac = clamp(this.foremanCalloutTimer / Math.max(0.2, this.foremanCalloutMaxDur), 0, 1);
    const popLift = Math.sin(Math.min(1, (1 - frac) * 4.5) * Math.PI * 0.5) * 7;
    const fadeAlpha = clamp(frac * 3.0, 0, 1);

    const calloutFont = '700 8.6px "IBM Plex Mono", ui-monospace, monospace';
    const estW = Math.max(54, measureTextFast(ctx, this.foremanCallout, calloutFont) + 20);
    let cx = this.x;
    if (Number.isFinite(maxX) && maxX > estW + 16) {
      cx = clamp(cx, estW * 0.5 + 8, maxX - estW * 0.5 - 8);
    }
    const cy = this.y - 116 * this.scale - popLift;
    const accent = this.foremanCalloutColor || theme.gold;
    const isDanger = accent === theme.vermilion;

    drawStenciledTag(ctx, cx, cy, this.foremanCallout, {
      align: 'center',
      fontSize: 8.6,
      fontWeight: 700,
      bg: isDanger ? theme.vermilion : theme.surface,
      fg: isDanger ? '#FAF6EC' : theme.ink,
      borderColor: isDanger ? theme.ink : accent,
      dotColor: isDanger ? null : accent,
      chamfer: 2,
      paddingX: 5.5,
      paddingY: 2.2,
      alpha: fadeAlpha * 0.98,
    });
  }

  // Dedicated floating archival stencil micro-tag pill above notable tx penguins (collision-checked)
  drawTxLabel(ctx, time, usedRects = [], opts = {}) {
    if (this.role !== 'tx' || !this.tx) return;
    const { showLabels = true, isSparse = false, maxX = 0 } = opts;
    if (!showLabels && !this.hovered && !this.spotlighted) return;
    if (this.dimmed && !this.hovered) return;

    const alpha = this.fadeAlpha * this.opacityOverride;
    if (alpha < 0.35) return;

    const style = getTxKindStyle(this.txKind);
    const isNotable = style.notable || this.hovered || this.spotlighted || (isSparse && (this.tx.valueEth || 0) >= 0.05);
    if (!isNotable) return;

    const theme = getActiveTheme();
    const rawAction = String(this.tx.actionLabel || style.label || '').trim();
    const cleaned = rawAction.length > 14 ? `${rawAction.slice(0, 13)}…` : rawAction;
    // Avoid duplicating glyph if actionLabel already starts with an arrow/symbol
    const startsWithSym = /^[☠⇄→←∞⚡★◆⌘◉◩⇶◈Ξ]/.test(cleaned);
    const labelText = startsWithSym ? cleaned : `${style.glyph} ${cleaned}`;

    const isUnlimitedApproval = this.txKind === 'approval' && this.tx.approvalScope === 'unlimited';
    const isDanger = this.txKind === 'poison' || isUnlimitedApproval;
    const labelWeight = isDanger || this.spotlighted ? 700 : 600;
    const labelFont = `${labelWeight} 8.2px "IBM Plex Mono", ui-monospace, monospace`;
    const estW = Math.max(46, measureTextFast(ctx, labelText, labelFont) + 19);
    const estH = 16;
    const lx = maxX > estW + 16
      ? clamp(this.x, 8 + estW * 0.5, maxX - 8 - estW * 0.5)
      : this.x;
    const ly = this.y - 104 * this.scale - (this.isSliding ? -16 * this.scale : 0);
    const box = { x: lx - estW * 0.5, y: ly - estH * 0.5, w: estW, h: estH };

    // De-clutter: skip if overlapping an already-placed higher-priority label (unless hovered/spotlighted/poison)
    const force = this.hovered || this.spotlighted || this.txKind === 'poison' || this.txKind === 'whale';
    if (!force && Array.isArray(usedRects)) {
      for (const r of usedRects) {
        if (
          box.x < r.x + r.w + 4 &&
          box.x + box.w + 4 > r.x &&
          box.y < r.y + r.h + 3 &&
          box.y + box.h + 3 > r.y
        ) {
          return;
        }
      }
    }

    const borderCol = isDanger ? theme.vermilion : style.color;
    const tagBg = isDanger && !theme.isDark
      ? 'rgba(252, 240, 236, 0.94)'
      : isDanger && theme.isDark
        ? 'rgba(54, 18, 28, 0.92)'
        : theme.isDark
          ? 'rgba(13, 30, 54, 0.88)'
          : 'rgba(247, 243, 232, 0.90)';

    const drawn = drawStenciledTag(ctx, lx, ly, labelText, {
      align: 'center',
      fontSize: 8.2,
      fontWeight: isDanger || this.spotlighted ? 700 : 600,
      bg: tagBg,
      fg: isDanger ? (theme.isDark ? '#FF9C98' : theme.vermilion) : theme.ink,
      borderColor: borderCol,
      dotColor: style.color,
      chamfer: 2,
      paddingX: 5,
      paddingY: 2,
      alpha: alpha * (this.hovered || this.spotlighted ? 1 : 0.94),
      borderAlpha: isDanger || this.spotlighted ? 0.96 : 0.78,
    });

    if (Array.isArray(usedRects) && drawn) {
      usedRects.push(drawn);
    }
  }

  #drawFoot(ctx, f, boilFrame, seed, alpha, theme, isCompact) {
    drawInkPath(ctx, [
      { x: f.hipX, y: f.hipY },
      { x: (f.hipX + f.x) * 0.5 - 1, y: (f.hipY + f.y) * 0.5 },
      { x: f.x, y: f.y - 2 },
    ], {
      color: theme.ink,
      lineWidth: isCompact ? 1.75 : 1.55,
      alpha,
      wobble: isCompact ? 0.25 : 0.45,
      step: 10,
      seed,
      boilFrame,
    });

    const toes = [
      { x: f.x + 9, y: f.y - 1.5 },
      { x: f.x + 7.5, y: f.y + 1.2 },
      { x: f.x - 4.5, y: f.y - 0.5 },
    ].map((pt) => rotatePt(pt, f.x, f.y - 1.5, f.angle));

    for (let i = 0; i < toes.length; i++) {
      drawInkPath(ctx, [
        { x: f.x, y: f.y - 1.5 },
        toes[i],
      ], {
        color: theme.ink,
        lineWidth: isCompact ? 1.5 : 1.35,
        alpha,
        wobble: isCompact ? 0.2 : 0.35,
        step: 10,
        seed: seed + 10 + i * 3,
        boilFrame,
      });
    }
  }

  #drawScarf(ctx, time, color, theme) {
    const wave = Math.sin(time * 9 + this.seed) * 4.5;
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.2;

    // Collar band
    ctx.beginPath();
    ctx.moveTo(-19, -66);
    ctx.quadraticCurveTo(3, -59, 21, -65);
    ctx.lineTo(20, -58);
    ctx.quadraticCurveTo(2, -52, -20, -59);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fluttering scarf tail
    ctx.beginPath();
    ctx.moveTo(-17, -62);
    ctx.quadraticCurveTo(-30, -64 + wave * 0.4, -40, -55 + wave);
    ctx.lineTo(-37, -48 + wave);
    ctx.quadraticCurveTo(-27, -56 + wave * 0.4, -15, -57);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawBanditMask(ctx, theme) {
    // Dark vermilion domino bandit eye-mask for address-poisoning spoof penguins!
    ctx.save();
    ctx.fillStyle = theme.vermilion;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-18, -79);
    ctx.quadraticCurveTo(2, -82, 22, -78);
    ctx.lineTo(22, -71);
    ctx.quadraticCurveTo(2, -73, -18, -73);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Little fluttering mask knot behind nape
    ctx.beginPath();
    ctx.moveTo(-18, -76);
    ctx.lineTo(-27, -81);
    ctx.lineTo(-25, -75);
    ctx.lineTo(-29, -71);
    ctx.lineTo(-18, -74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawCourierCap(ctx, color, theme) {
    // Warm gold courier vest collar + jaunty CEX delivery cap
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.2;
    // Vest collar trim
    ctx.beginPath();
    ctx.moveTo(-17, -64);
    ctx.quadraticCurveTo(3, -55, 20, -63);
    ctx.lineTo(18, -56);
    ctx.quadraticCurveTo(3, -49, -18, -57);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Small gold courier pillbox cap
    ctx.beginPath();
    ctx.moveTo(-11, -89);
    ctx.lineTo(-8, -99);
    ctx.lineTo(11, -98);
    ctx.lineTo(15, -89);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Visor lip
    ctx.beginPath();
    ctx.moveTo(11, -89);
    ctx.lineTo(24, -86);
    ctx.stroke();
    ctx.restore();
  }

  #drawClerkBeret(ctx, color, theme) {
    // Plum clerk beret for ERC-20 / Permit2 approval penguins
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-16, -88);
    ctx.quadraticCurveTo(-18, -101, 2, -101);
    ctx.quadraticCurveTo(18, -100, 17, -89);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tiny beret stem pip
    ctx.beginPath();
    ctx.moveTo(1, -101);
    ctx.lineTo(3, -106);
    ctx.stroke();
    ctx.restore();
  }

  #drawTokenSash(ctx, color, theme) {
    // Verdigris diagonal courier sash for ERC-20 token transfers
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-15, -66);
    ctx.lineTo(-7, -68);
    ctx.lineTo(18, -32);
    ctx.lineTo(11, -28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawArchitectCap(ctx, theme) {
    // Contract-deployment architect drafting cap
    ctx.save();
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-15, -88);
    ctx.lineTo(-2, -104);
    ctx.lineTo(16, -88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.gold;
    ctx.beginPath();
    ctx.arc(0, -94, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  #drawBuilderCollarAndHat(ctx, color, theme, boilFrame) {
    // Builder pigment neckerchief collar
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-18, -65);
    ctx.quadraticCurveTo(4, -56, 21, -64);
    ctx.lineTo(18, -56);
    ctx.quadraticCurveTo(3, -49, -18, -58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Iconic tiny hand-inked builder hard-hat perched on crown
    const hatPts = [
      { x: -16, y: -88 },
      { x: -12, y: -102 },
      { x: 3, y: -106 },
      { x: 16, y: -100 },
      { x: 21, y: -87 },
    ];
    drawWashShape(ctx, hatPts, {
      color,
      deepColor: theme.inkSoft,
      alpha: 0.92,
      wobble: 0.9,
      step: 7,
      seed: this.seed + 88,
      boilFrame,
      multiply: false,
    });
    drawInkPath(ctx, hatPts, {
      closed: true,
      color: theme.ink,
      lineWidth: 1.4,
      wobble: 0.6,
      seed: this.seed + 89,
      boilFrame,
    });
    // Hard-hat brim
    drawInkPath(ctx, [
      { x: -19, y: -87 },
      { x: 3, y: -88 },
      { x: 27, y: -84 },
    ], {
      color: theme.ink,
      lineWidth: 2.0,
      wobble: 0.5,
      seed: this.seed + 90,
      boilFrame,
    });
  }

  #drawCrewCap(ctx, color, theme, boilFrame) {
    const capPts = [
      { x: -14, y: -88 },
      { x: -8, y: -99 },
      { x: 8, y: -100 },
      { x: 18, y: -90 },
    ];
    drawWashShape(ctx, capPts, {
      color,
      alpha: 0.92,
      wobble: 0.8,
      step: 7,
      seed: this.seed + 93,
      boilFrame,
      multiply: false,
    });
    drawInkPath(ctx, capPts, {
      closed: true,
      color: theme.ink,
      lineWidth: 1.35,
      wobble: 0.55,
      seed: this.seed + 94,
      boilFrame,
    });
    // Crisp visor bill
    drawInkPath(ctx, [
      { x: 14, y: -89 },
      { x: 30, y: -86 },
      { x: 18, y: -85 },
    ], {
      color: theme.ink,
      lineWidth: 1.8,
      wobble: 0.4,
      seed: this.seed + 95,
      boilFrame,
    });
  }

  #drawPickaxe(ctx, pivot, wingAngle, theme) {
    const tip = rotatePt({ x: 36, y: -42 }, pivot.x, pivot.y, wingAngle);
    ctx.save();
    ctx.translate(tip.x, tip.y);
    ctx.rotate(wingAngle + 0.55);

    // Wooden handle
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, 14);
    ctx.lineTo(14, -22);
    ctx.stroke();

    // Soot-iron curved pick head
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(14, -27, 26, -15);
    ctx.stroke();

    // Builder pigment glint on pick tip
    ctx.fillStyle = this.accentColor || theme.ochre;
    ctx.beginPath();
    ctx.arc(25, -15, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  #drawWaxStamp(ctx, pivot, wingAngle, theme) {
    const tip = rotatePt({ x: 36, y: -42 }, pivot.x, pivot.y, wingAngle);
    ctx.save();
    ctx.translate(tip.x, tip.y);
    ctx.rotate(wingAngle + 0.25);

    // Turned wooden stamp handle
    ctx.fillStyle = theme.umber;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-3, -18, 8, 18, 3);
    ctx.fill();
    ctx.stroke();

    // Brass & plum wax die base
    ctx.fillStyle = theme.plum;
    ctx.beginPath();
    ctx.roundRect(-10, -2, 22, 8, 2);
    ctx.fill();
    ctx.stroke();

    // Tiny gold crest dot
    ctx.fillStyle = theme.gold;
    ctx.beginPath();
    ctx.arc(1, -14, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  #drawForemanCap(ctx, theme, boilFrame) {
    // Hand-inked gold-ochre Quarry Foreman peaked cap & visor + subtle ink band
    const capPts = [
      { x: -15, y: -88 },
      { x: -11, y: -101 },
      { x: 5, y: -103 },
      { x: 18, y: -96 },
      { x: 20, y: -87 },
    ];
    drawWashShape(ctx, capPts, {
      color: theme.ochre,
      deepColor: theme.gold,
      alpha: 0.95,
      wobble: 0.8,
      step: 7,
      seed: this.seed + 101,
      boilFrame,
      multiply: false,
    });
    drawInkPath(ctx, capPts, {
      closed: true,
      color: theme.ink,
      lineWidth: 1.4,
      wobble: 0.55,
      seed: this.seed + 102,
      boilFrame,
    });

    // Dark soot cap band & crisp peaked visor bill
    drawInkPath(ctx, [
      { x: -16, y: -88 },
      { x: 3, y: -89 },
      { x: 21, y: -87 },
    ], {
      color: theme.ink,
      lineWidth: 2.3,
      wobble: 0.4,
      seed: this.seed + 103,
      boilFrame,
    });
    drawInkPath(ctx, [
      { x: 14, y: -88 },
      { x: 32, y: -84 },
      { x: 20, y: -83 },
    ], {
      color: theme.ink,
      lineWidth: 2.0,
      wobble: 0.35,
      seed: this.seed + 104,
      boilFrame,
    });

    // Tiny gold-rimmed emblem badge on front of Foreman cap
    ctx.save();
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(8, -94, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawForemanPaddle(ctx, pivot, wingAngle, theme) {
    // Articulating soot-and-gold Auctioneer Signal Paddle / Baton held at far wing
    const tip = rotatePt({ x: 36, y: -42 }, pivot.x, pivot.y, wingAngle);
    ctx.save();
    ctx.translate(tip.x, tip.y);
    const waveTilt = this.foremanWaveTimer > 0 ? -0.22 : 0.38;
    ctx.rotate(wingAngle + waveTilt);

    // Soot wooden handle
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, -14);
    ctx.stroke();

    // Round archival gold-ochre auctioneer paddle disc
    ctx.fillStyle = this.foremanWaveTimer > 0 ? theme.gold : theme.ochre;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.arc(0, -22, 8.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner soot ring & crisp ETH/bidding diamond glyph on paddle face
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, -22, 5.8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = theme.ink;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(3, -22);
    ctx.lineTo(0, -18);
    ctx.lineTo(-3, -22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  #drawCarriedOre(ctx, time, theme) {
    const prio = Number(this.tx?.priorityGwei || 0.5);
    const oreScale = clamp(0.88 + Math.log10(1 + prio) * 0.40, 0.88, 1.50);
    const bob = Math.sin(time * 7 + this.seed) * 1.4;
    const style = getTxKindStyle(this.txKind);

    ctx.save();
    ctx.translate(40, -68 + bob);
    ctx.scale(oreScale, oreScale);

    if (this.txKind === 'poison') {
      // Cracked, smoking vermilion counterfeit coin!
      ctx.fillStyle = theme.vermilion;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Jagged crack line across coin
      ctx.strokeStyle = theme.belly;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-4, -5);
      ctx.lineTo(1, -1);
      ctx.lineTo(-2, 2);
      ctx.lineTo(3, 6);
      ctx.stroke();

      // Tiny rising ink smoke wisps
      const wisp = (time * 3 + this.seed) % 1;
      ctx.strokeStyle = theme.vermilion;
      ctx.globalAlpha = 0.7 * (1 - wisp);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(2 + Math.sin(time * 8) * 2, -11 - wisp * 8, 2.2 + wisp * 2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.txKind === 'swap') {
      // Dual overlapping swap coins + opposing arrow glint
      ctx.fillStyle = theme.cobalt;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(-3.5, -2.5, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.verdigris;
      ctx.beginPath();
      ctx.arc(4, 2.5, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny swap arrow stroke
      ctx.strokeStyle = theme.belly;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-5, -2.5);
      ctx.lineTo(-1, -2.5);
      ctx.moveTo(2, 2.5);
      ctx.lineTo(6, 2.5);
      ctx.stroke();
    } else if (this.txKind === 'exchange') {
      // Stamped gold/umber CEX courier briefcase!
      ctx.fillStyle = style.color;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-9, -5.5, 18, 12, 2);
      ctx.fill();
      ctx.stroke();

      // Briefcase handle
      ctx.beginPath();
      ctx.moveTo(-4, -5.5);
      ctx.lineTo(-4, -9);
      ctx.lineTo(4, -9);
      ctx.lineTo(4, -5.5);
      ctx.stroke();

      // Clasp stamp
      ctx.fillStyle = theme.ink;
      ctx.fillRect(-2, -1, 4, 3);
    } else if (this.txKind === 'approval') {
      // Rolled parchment approval scroll + wax seal (vermilion ! pulse if unlimited!)
      const isUnlimited = this.tx?.approvalScope === 'unlimited';
      ctx.fillStyle = theme.surface;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(-9, -5, 18, 10, 3);
      ctx.fill();
      ctx.stroke();

      // Wax seal in center
      ctx.fillStyle = isUnlimited ? theme.vermilion : style.color;
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isUnlimited) {
        // Pulsing vermilion warning halo for unlimited allowance!
        ctx.strokeStyle = theme.vermilion;
        ctx.lineWidth = 1.3;
        ctx.globalAlpha = 0.55 + Math.sin(time * 9) * 0.35;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (this.txKind === 'token') {
      // Minted round verdigris ERC-20 medallion
      ctx.fillStyle = style.color;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = theme.belly;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.txKind === 'blob') {
      // Faceted EIP-4844 KZG cobalt crystal diamond
      ctx.fillStyle = theme.cobalt;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 11);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.belly;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 2);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();
    } else if (this.txKind === 'whale') {
      // Gleaming stacked gold ingot
      ctx.fillStyle = theme.gold;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-9, -4);
      ctx.lineTo(9, -4);
      ctx.lineTo(12, 6);
      ctx.lineTo(-12, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-6, -10);
      ctx.lineTo(6, -10);
      ctx.lineTo(8, -4);
      ctx.lineTo(-8, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.txKind === 'mev') {
      // Tangerine lightning shard
      ctx.fillStyle = theme.tangerine;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.lineTo(-6, 1);
      ctx.lineTo(0, 1);
      ctx.lineTo(-3, 10);
      ctx.lineTo(7, -2);
      ctx.lineTo(1, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.txKind === 'deploy') {
      // Rolled cyanotype blueprint tube
      ctx.fillStyle = theme.cobalt;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(-10, -4, 20, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.gold;
      ctx.fillRect(-1.5, -4.5, 3, 9);
    } else if (this.txKind === 'nft') {
      // Framed rose-plum gem portrait
      ctx.fillStyle = style.color;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(-7, -8, 14, 16, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.gold;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(3.5, 0);
      ctx.lineTo(0, 4);
      ctx.lineTo(-3.5, 0);
      ctx.closePath();
      ctx.fill();
    } else if (this.txKind === 'bridge') {
      // Arched slate-blue bridge token
      ctx.fillStyle = style.color;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 2, 8, Math.PI, 0);
      ctx.lineTo(8, 6);
      ctx.lineTo(3.5, 6);
      ctx.arc(0, 6, 3.5, 0, Math.PI, true);
      ctx.lineTo(-8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.txKind === 'defi') {
      // Teal-umber DeFi vault octagon
      ctx.fillStyle = style.color;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-4, -7);
      ctx.lineTo(4, -7);
      ctx.lineTo(7, -4);
      ctx.lineTo(7, 4);
      ctx.lineTo(4, 7);
      ctx.lineTo(-4, 7);
      ctx.lineTo(-7, 4);
      ctx.lineTo(-7, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.belly;
      ctx.fillRect(-2, -2, 4, 4);
    } else {
      // Hand-inked soot-ochre ETH pebble
      ctx.fillStyle = theme.ochre;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-6, -3);
      ctx.lineTo(-1, -7);
      ctx.lineTo(6, -4);
      ctx.lineTo(7, 3);
      ctx.lineTo(1, 7);
      ctx.lineTo(-7, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }
}

// Alias for compatibility
export const Penguin = PenguinActor;
