import { Sessions, roomPath, roomUrl } from './sessions';

describe('Room addresses', () => {
  it('point to the room on this server', () => {
    expect(roomUrl({ code: 'abc' })).toBe('/api/rooms/abc');
    expect(roomPath({ code: 'abc' })).toBe('/r/abc');
  });

  it('keep the seats in different rooms apart', () => {
    const sessions = new Sessions();
    localStorage.setItem('lying-circles:room:abc', 'one');
    localStorage.setItem('lying-circles:room:xyz', 'other');
    expect(sessions.token({ code: 'abc' })).toBe('one');
    sessions.forget({ code: 'abc' });
    expect(sessions.token({ code: 'abc' })).toBeNull();
    expect(sessions.token({ code: 'xyz' })).toBe('other');
    localStorage.clear();
  });
});
