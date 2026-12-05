// Group booking helpers. The server is authoritative for prices, durations
// and times; these only shape the customer's choices and preview the plan.

export const GROUP_DEFAULT_MAX = 4;
export const ME = 'me';

// Matches the database: each next person starts on the next 15-minute step.
export const groupStep = minutes => Math.ceil(minutes / 15) * 15;

export const addMinutes = (time, minutes) => {
  const [hours, mins] = time.split(':').map(Number);
  const total = hours * 60 + mins + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

// Start time of each person when the first one starts at `time`.
export const personStartTimes = (time, durations) => {
  let offset = 0;
  return durations.map(duration => { const start = addMinutes(time, offset); offset += groupStep(duration); return start; });
};

// Expands service quantities into one row per service unit, keeping any
// existing assignment for units that remain.
export const expandUnits = (quantities, previous = []) => {
  const units = [];
  Object.entries(quantities).forEach(([serviceId, count]) => {
    const kept = previous.filter(unit => unit.serviceId === serviceId);
    for (let index = 0; index < count; index++) units.push({ key: `${serviceId}:${index}`, serviceId, person: kept[index]?.person || '' });
  });
  return units;
};

// Groups assigned units into people, in the order people were first chosen.
export const groupPeople = units => {
  const people = [];
  for (const unit of units) {
    if (!unit.person) return { error: 'UNASSIGNED', people: [] };
    let person = people.find(item => item.key === unit.person);
    if (!person) { person = { key: unit.person, serviceIds: [] }; people.push(person); }
    if (person.serviceIds.includes(unit.serviceId)) return { error: 'DUPLICATE_SERVICE', people: [] };
    person.serviceIds.push(unit.serviceId);
  }
  if (people.length < 2) return { error: 'NEED_TWO', people };
  return { error: '', people };
};

export const cleanPersonName = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
export const validPersonName = value => {
  const name = cleanPersonName(value);
  return name.length >= 1 && name.length <= 40 && !/[<>\p{Cc}]/u.test(name);
};
