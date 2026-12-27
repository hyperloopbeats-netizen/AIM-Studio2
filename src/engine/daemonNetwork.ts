import { DaemonCategory, EventDaemon, StudioEvent } from '../types/studio';

const CATEGORIES: DaemonCategory[] = [
  'Audio Transient',
  'Silence Condenser',
  'Gain Guard',
  'Cable Physics',
  'Drive Sync',
  'AI Bridge',
];

const EVENT_CHANNELS: Record<DaemonCategory, string[]> = {
  'Audio Transient': ['audio:transient', 'audio:beat_lock'],
  'Silence Condenser': ['audio:silence_gap', 'audio:wave_round'],
  'Gain Guard': ['rack:dial_turn', 'rack:switch_toggle'],
  'Cable Physics': ['cable:patch', 'cable:unpatch'],
  'Drive Sync': ['drive:sync', 'library:read'],
  'AI Bridge': ['ai:directive', 'export:wav'],
  'FPS Camera': ['fps:move_look', 'rack:whole_fit'],
  'Chair Physics': ['chair:bump_spin', 'chair:side_switch'],
  'SSL Console': ['ssl:channel_route'],
  'Honeycomb Stage': ['honeycomb:acoustics', 'mobile:viewport_guard'],
};

export class DaemonNetwork {
  public readonly daemons: EventDaemon[];
  private eventLog: StudioEvent[] = [];
  private totalEvents = 0;
  private listeners: Set<() => void> = new Set();
  private automationEnabled = true;
  private autoGainGuard = true;

  constructor() {
    this.daemons = this.spawnDaemons();
  }

  private spawnDaemons(): EventDaemon[] {
    const list: EventDaemon[] = [];
    for (let i = 0; i < 100; i++) {
      const cat = CATEGORIES[i % CATEGORIES.length];
      const channels = EVENT_CHANNELS[cat];
      const subscribedEvent = channels[Math.floor(i / CATEGORIES.length) % channels.length];
      const num = String(i + 1).padStart(3, '0');
      list.push({
        id: `DM-${num}`,
        name: `${cat.replace(/\s+/g, '')}Daemon-${num}`,
        category: cat,
        subscribedEvent,
        executions: 0,
        active: true,
        lastTriggeredAt: null,
      });
    }

    // +20 Dedicated Spatial, Chair Physics, SSL Console, Whole-Rack & Honeycomb Daemons (DM-101..DM-120)
    const extraSpecs: Array<{
      name: string;
      category: DaemonCategory;
      subscribedEvent: string;
    }> = [
      { name: 'DualThumbstickServo', category: 'FPS Camera', subscribedEvent: 'fps:move_look' },
      { name: 'CinematicViewDamper', category: 'FPS Camera', subscribedEvent: 'fps:move_look' },
      { name: 'MobileTouchJoystickFilter', category: 'FPS Camera', subscribedEvent: 'fps:move_look' },
      { name: 'RoomBoundaryCollision', category: 'FPS Camera', subscribedEvent: 'fps:move_look' },
      { name: 'WholeRackAutoFramer', category: 'FPS Camera', subscribedEvent: 'rack:whole_fit' },
      { name: 'PortraitAspectCompensator', category: 'FPS Camera', subscribedEvent: 'rack:whole_fit' },
      { name: 'ChairBumpImpulsePhysics', category: 'Chair Physics', subscribedEvent: 'chair:bump_spin' },
      { name: 'SwivelTorqueIntegrator', category: 'Chair Physics', subscribedEvent: 'chair:bump_spin' },
      { name: 'CockpitLeftWingServo', category: 'Chair Physics', subscribedEvent: 'chair:side_switch' },
      { name: 'CockpitCenterSslServo', category: 'Chair Physics', subscribedEvent: 'chair:side_switch' },
      { name: 'CockpitRightRackServo', category: 'Chair Physics', subscribedEvent: 'chair:side_switch' },
      { name: 'CamoSeatMountAnchor', category: 'Chair Physics', subscribedEvent: 'chair:side_switch' },
      { name: 'SslCab1AnalogRouter', category: 'SSL Console', subscribedEvent: 'ssl:channel_route' },
      { name: 'SslCab2SilenceRouter', category: 'SSL Console', subscribedEvent: 'ssl:channel_route' },
      { name: 'SslCab3LuxuryRouter', category: 'SSL Console', subscribedEvent: 'ssl:channel_route' },
      { name: 'SslCab4DacGuardRouter', category: 'SSL Console', subscribedEvent: 'ssl:channel_route' },
      { name: 'SslMasterBusDimMono', category: 'SSL Console', subscribedEvent: 'ssl:channel_route' },
      { name: 'HoneycombHexDiffuserRig', category: 'Honeycomb Stage', subscribedEvent: 'honeycomb:acoustics' },
      { name: 'VesaScreenBridgeAlign', category: 'Honeycomb Stage', subscribedEvent: 'honeycomb:acoustics' },
      { name: 'MobileViewportGuard', category: 'Honeycomb Stage', subscribedEvent: 'mobile:viewport_guard' },
    ];

    extraSpecs.forEach((spec, idx) => {
      const num = String(101 + idx).padStart(3, '0');
      list.push({
        id: `DM-${num}`,
        name: `${spec.name}-${num}`,
        category: spec.category,
        subscribedEvent: spec.subscribedEvent,
        executions: 0,
        active: true,
        lastTriggeredAt: null,
      });
    });

    return list;
  }

  public isAutomationEnabled(): boolean {
    return this.automationEnabled;
  }

  public setAutomationEnabled(enabled: boolean) {
    this.automationEnabled = enabled;
    for (const d of this.daemons) {
      d.active = enabled;
    }
    this.notify();
  }

  public isAutoGainGuardEnabled(): boolean {
    return this.autoGainGuard;
  }

  public setAutoGainGuardEnabled(enabled: boolean) {
    this.autoGainGuard = enabled;
    this.notify();
  }

  public emit(type: string, source: string, summary: string) {
    const now = Date.now();
    const matched = this.daemons.filter(
      (d) => d.active && d.subscribedEvent === type
    );

    if (matched.length === 0) return;

    for (const d of matched) {
      d.executions += 1;
      d.lastTriggeredAt = now;
    }
    this.totalEvents += 1;

    const lead = matched[this.totalEvents % matched.length];
    this.eventLog.unshift({
      id: `evt-${now}-${this.totalEvents}`,
      type,
      source,
      daemonId: lead.id,
      summary,
      timestamp: now,
    });

    if (this.eventLog.length > 40) {
      this.eventLog.length = 40;
    }

    this.notify();
  }

  public getEventLog(): StudioEvent[] {
    return this.eventLog;
  }

  public getStats() {
    let activeCount = 0;
    let totalExecutions = 0;
    for (const d of this.daemons) {
      if (d.active) activeCount += 1;
      totalExecutions += d.executions;
    }
    return {
      totalDaemons: this.daemons.length,
      activeCount,
      totalExecutions,
      totalEvents: this.totalEvents,
    };
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    for (const cb of this.listeners) {
      cb();
    }
  }
}
