import { describe, expect, it } from 'vitest';
import { addMinutes, expandUnits, groupPeople, groupStep, personStartTimes, validPersonName } from './groupBooking';

describe('group booking helpers', () => {
  it('rounds each next start up to the 15-minute grid like the database', () => {
    expect([15, 20, 30, 45, 50].map(groupStep)).toEqual([15, 30, 30, 45, 60]);
    expect(personStartTimes('09:00', [45, 30])).toEqual(['09:00', '09:45']);
    expect(personStartTimes('11:00', [20, 15, 30])).toEqual(['11:00', '11:30', '11:45']);
    expect(addMinutes('23:45', 30)).toBe('00:15');
  });
  it('expands quantities and keeps assignments that remain', () => {
    const units = expandUnits({ cut: 2, beard: 1 });
    expect(units.map(unit => unit.key)).toEqual(['cut:0', 'cut:1', 'beard:0']);
    const assigned = units.map((unit, index) => ({ ...unit, person: index === 1 ? 'ali' : 'me' }));
    expect(expandUnits({ cut: 1, beard: 1 }, assigned).map(unit => unit.person)).toEqual(['me', 'me']);
  });
  it('groups services by person and explains what is missing', () => {
    expect(groupPeople([{ serviceId: 'cut', person: 'me' }, { serviceId: 'cut', person: 'ali' }, { serviceId: 'beard', person: 'me' }]))
      .toEqual({ error: '', people: [{ key: 'me', serviceIds: ['cut', 'beard'] }, { key: 'ali', serviceIds: ['cut'] }] });
    expect(groupPeople([{ serviceId: 'cut', person: '' }]).error).toBe('UNASSIGNED');
    expect(groupPeople([{ serviceId: 'cut', person: 'me' }, { serviceId: 'cut', person: 'me' }]).error).toBe('DUPLICATE_SERVICE');
    expect(groupPeople([{ serviceId: 'cut', person: 'me' }, { serviceId: 'beard', person: 'me' }]).error).toBe('NEED_TWO');
  });
  it('accepts the same names the server accepts', () => {
    expect(validPersonName('  Ali  (son) ')).toBe(true);
    expect(validPersonName('علي')).toBe(true);
    expect(validPersonName('')).toBe(false);
    expect(validPersonName('a'.repeat(41))).toBe(false);
    expect(validPersonName('<b>')).toBe(false);
  });
});
