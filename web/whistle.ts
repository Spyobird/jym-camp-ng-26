// Portal players' phones do not buzz, so a GM whistles too. '' when there are none.
export const whistleReminder = (portalCount: number) =>
  portalCount ? `${portalCount} Portal ${portalCount === 1 ? 'player' : 'players'} won't be buzzed: whistle` : '';
