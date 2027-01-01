import type { Family } from './types';

/** exercise id and target for each line, for Levels 1, 2 and 3. */
type L = [string, number][];
export interface CardSource {
  id: string; identity?: string; version: number; title: string; family: Family; effort: 'gentle' | 'moderate';
  reserve?: boolean; levels: [L, L, L]; spacing?: { families: Family[]; days: number };
}
const c = (id: string, title: string, family: Family, effort: 'gentle' | 'moderate', l1: L, l2: L, l3: L, more: Partial<CardSource> = {}): CardSource =>
  ({ id, version: 1, title, family, effort, levels: [l1, l2, l3], ...more });

// PREVIEW CONTENT. No card here has been approved by a fitness professional. Change a card → raise its version.
export const CARD_SOURCES: CardSource[] = [
  // Moderate
  c('push-squat', 'Push & squat', 'push', 'moderate', [['push-up', 10]], [['push-up', 15], ['squat', 10]], [['push-up', 20], ['squat', 15], ['sit-up', 10]]),
  c('easy-steps', 'Easy steps', 'march', 'moderate', [['march', 30]], [['march', 45], ['side-step', 10]], [['march', 60], ['side-step', 16], ['heel-tap', 10]]),
  c('lower-body', 'Lower body', 'squat', 'moderate', [['chair-stand', 6]], [['chair-stand', 10], ['calf-raise', 8]], [['chair-stand', 12], ['calf-raise', 12], ['leg-curl', 10]]),
  c('core-control', 'Core control', 'core', 'moderate', [['knee-lift', 6]], [['knee-lift', 10], ['heel-slide', 6]], [['knee-lift', 16], ['heel-slide', 10], ['bird-dog', 8]]),
  c('side-to-side', 'Side to side', 'side', 'moderate', [['side-step', 10]], [['side-step', 16], ['march', 20]], [['side-step', 20], ['march', 30], ['step-touch', 10]]),
  c('squat-reach', 'Squat & reach', 'squat', 'moderate', [['squat', 6]], [['squat', 10], ['overhead-reach', 10]], [['squat', 15], ['overhead-reach', 16], ['calf-raise', 10]]),
  c('bridge-builder', 'Bridge builder', 'hinge', 'moderate', [['glute-bridge', 6]], [['glute-bridge', 10], ['dead-bug', 6]], [['glute-bridge', 15], ['dead-bug', 10], ['bird-dog', 8]]),
  c('wall-work', 'Wall work', 'push', 'moderate', [['wall-push-up', 8]], [['wall-push-up', 12], ['wall-slide', 8]], [['wall-push-up', 16], ['wall-slide', 10], ['mini-squat', 12]]),
  c('punch-step', 'Punch & step', 'arms', 'moderate', [['punch', 16]], [['punch', 24], ['step-touch', 12]], [['punch', 30], ['step-touch', 20], ['squat', 8]]),
  c('steady-hold', 'Steady hold', 'core', 'moderate', [['plank', 10]], [['plank', 20], ['glute-bridge', 8]], [['plank', 30], ['glute-bridge', 12], ['knee-lift', 12]]),
  c('hinge-row', 'Hinge & row', 'hinge', 'moderate', [['hip-hinge', 8]], [['hip-hinge', 12], ['bent-row', 10]], [['hip-hinge', 15], ['bent-row', 15], ['calf-raise', 12]]),
  c('counter-power', 'Counter push', 'push', 'moderate', [['counter-push-up', 6]], [['counter-push-up', 10], ['knee-lift', 10]], [['counter-push-up', 15], ['knee-lift', 16], ['squat', 10]]),
  c('step-back', 'Step back', 'squat', 'moderate', [['step-back', 6]], [['step-back', 10], ['punch', 16]], [['step-back', 16], ['punch', 24], ['knee-lift', 12]]),
  c('side-legs', 'Side legs', 'side', 'moderate', [['side-leg-lift', 8]], [['side-leg-lift', 12], ['mini-squat', 8]], [['side-leg-lift', 20], ['mini-squat', 12], ['back-leg-reach', 12]]),
  c('calf-climb', 'Calf climb', 'calf', 'moderate', [['calf-raise', 8]], [['calf-raise', 12], ['chair-stand', 8]], [['calf-raise', 20], ['chair-stand', 10], ['toe-raise', 12]]),
  c('forward-steps', 'Forward steps', 'march', 'moderate', [['step-forward', 10]], [['step-forward', 16], ['hip-hinge', 8]], [['step-forward', 24], ['hip-hinge', 12], ['punch', 20]]),
  c('dead-bug-day', 'Slow & strong', 'core', 'moderate', [['dead-bug', 6]], [['dead-bug', 10], ['side-leg-lift', 10]], [['dead-bug', 16], ['side-leg-lift', 16], ['wall-push-up', 12]]),
  c('row-march', 'Row & march', 'posture', 'moderate', [['bent-row', 8]], [['bent-row', 12], ['march', 30]], [['bent-row', 16], ['march', 45], ['calf-raise', 12]]),
  c('touch-tempo', 'Step-touch tempo', 'side', 'moderate', [['step-touch', 12]], [['step-touch', 20], ['wall-push-up', 8]], [['step-touch', 30], ['wall-push-up', 12], ['step-back', 10]]),
  c('back-legs', 'Back of the legs', 'hinge', 'moderate', [['back-leg-reach', 8]], [['back-leg-reach', 14], ['squat', 8]], [['back-leg-reach', 20], ['squat', 12], ['plank', 20]]),
  c('mini-squats', 'Small squats', 'squat', 'moderate', [['mini-squat', 8]], [['mini-squat', 12], ['side-step', 12]], [['mini-squat', 20], ['side-step', 20], ['counter-push-up', 10]]),
  // Gentle
  c('mobility', 'Mobility', 'upper-mobility', 'gentle', [['shoulder-roll', 6]], [['shoulder-roll', 8], ['seated-turn', 6]], [['shoulder-roll', 10], ['seated-turn', 8], ['ankle-circle', 10]]),
  c('gentle-reset', 'Gentle reset', 'calf', 'gentle', [['seated-heel-raise', 6]], [['seated-heel-raise', 8], ['shoulder-roll', 6]], [['seated-heel-raise', 10], ['shoulder-roll', 8], ['seated-reach', 6]]),
  c('gentle-turns', 'Gentle turns', 'spine-mobility', 'gentle', [['seated-turn', 6]], [['seated-turn', 8], ['chest-opener', 6]], [['seated-turn', 10], ['chest-opener', 8], ['ankle-circle', 6]]),
  c('open-chest', 'Open up', 'upper-mobility', 'gentle', [['chest-opener', 6]], [['chest-opener', 8], ['side-bend', 6]], [['chest-opener', 10], ['side-bend', 8], ['seated-heel-raise', 10]]),
  c('easy-back', 'Easy back', 'spine-mobility', 'gentle', [['cat-cow', 5]], [['cat-cow', 8], ['shoulder-roll', 6]], [['cat-cow', 10], ['shoulder-roll', 8], ['heel-slide', 8]]),
  c('seated-stroll', 'Seated stroll', 'march', 'gentle', [['seated-march', 30]], [['seated-march', 40], ['seated-reach', 6]], [['seated-march', 60], ['seated-reach', 10], ['seated-turn', 6]]),
  c('stand-tall', 'Stand tall', 'posture', 'gentle', [['blade-squeeze', 6]], [['blade-squeeze', 8], ['side-bend', 6]], [['blade-squeeze', 12], ['side-bend', 8], ['toe-raise', 8]]),
  c('happy-ankles', 'Happy ankles', 'calf', 'gentle', [['ankle-circle', 5]], [['ankle-circle', 8], ['seated-heel-slide', 8]], [['ankle-circle', 10], ['seated-heel-slide', 12], ['arm-circle', 8]]),
  c('side-stretch', 'Side stretch', 'spine-mobility', 'gentle', [['side-bend', 6]], [['side-bend', 8], ['wrist-circle', 8]], [['side-bend', 12], ['wrist-circle', 10], ['seated-leg-extension', 8]]),
  c('arm-ease', 'Arm ease', 'arms', 'gentle', [['overhead-reach', 6]], [['overhead-reach', 10], ['seated-heel-raise', 8]], [['overhead-reach', 14], ['seated-heel-raise', 12], ['seated-cat-cow', 6]]),
  c('balance-walk', 'Balance walk', 'calf', 'gentle', [['heel-toe-step', 6]], [['heel-toe-step', 10], ['blade-squeeze', 6]], [['heel-toe-step', 16], ['blade-squeeze', 10], ['side-bend', 6]]),
  c('small-circles', 'Small circles', 'upper-mobility', 'gentle', [['arm-circle', 6]], [['arm-circle', 10], ['seated-knee-lift', 6]], [['arm-circle', 14], ['seated-knee-lift', 10], ['seated-turn', 8]]),
  c('seated-legs', 'Seated legs', 'squat', 'gentle', [['seated-leg-extension', 6]], [['seated-leg-extension', 10], ['shoulder-roll', 6]], [['seated-leg-extension', 14], ['shoulder-roll', 10], ['seated-heel-dig', 10]]),
  // Reserve: used only when the main library has nothing eligible
  c('reserve-sit-reach', 'Sit & reach', 'upper-mobility', 'gentle', [['seated-reach', 6]], [['seated-reach', 8], ['seated-heel-dig', 8]], [['seated-reach', 12], ['seated-heel-dig', 12], ['blade-squeeze', 8]], { reserve: true }),
  c('reserve-seated-steps', 'Seated side taps', 'side', 'gentle', [['seated-side-tap', 8]], [['seated-side-tap', 12], ['chest-opener', 6]], [['seated-side-tap', 16], ['chest-opener', 8], ['seated-turn', 6]], { reserve: true }),
  c('reserve-seated-hinge', 'Easy hinge', 'hinge', 'gentle', [['seated-hinge', 5]], [['seated-hinge', 8], ['arm-circle', 6]], [['seated-hinge', 10], ['arm-circle', 8], ['seated-heel-raise', 8]], { reserve: true }),
];
