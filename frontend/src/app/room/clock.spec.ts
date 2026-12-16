import { TestBed } from '@angular/core/testing';
import { Clock } from './clock';

describe('Clock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts down, follows the server and stops at zero', () => {
    const fixture = TestBed.createComponent(Clock);
    const text = () => {
      fixture.detectChanges();
      return fixture.nativeElement.textContent;
    };
    fixture.componentRef.setInput('left', 61_000);
    expect(text()).toBe('1:01');
    vi.advanceTimersByTime(2000);
    expect(text()).toBe('0:59');
    fixture.componentRef.setInput('left', 5000);
    expect(text()).toBe('0:05');
    vi.advanceTimersByTime(9000);
    expect(text()).toBe('0:00');
  });
});
