import { Sessions, roomPath, roomUrl } from './sessions';

describe('Room addresses', () => {
  it('belong to the own server unless a game server is given', () => {
    expect(roomUrl({ code: 'abc' })).toBe('/api/rooms/abc');
    expect(roomPath({ code: 'abc' })).toBe('/r/abc');
    expect(roomUrl({ server: 'home', code: 'abc' })).toBe('/s/home/api/rooms/abc');
    expect(roomPath({ server: 'home', code: 'abc' })).toBe('/s/home/r/abc');
  });

  it('keep seats on different servers apart', () => {
    const sessions = new Sessions();
    localStorage.setItem('lying-circles:abc', 'own');
    localStorage.setItem('lying-circles:home/abc', 'remote');
    expect(sessions.token({ code: 'abc' })).toBe('own');
    sessions.forget({ code: 'abc' });
    expect(sessions.token({ server: 'home', code: 'abc' })).toBe('remote');
    localStorage.clear();
  });
});
