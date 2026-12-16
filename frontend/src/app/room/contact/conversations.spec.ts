import { Chat } from '../../core/protocol';
import { chatKey, conversations } from './conversations';

function chat(a: string, b: string, ...messages: [from: string, at: number][]): Chat {
  return {
    peers: [a, b],
    messages: messages.map(([from, at]) => ({ from, to: from === a ? b : a, text: 'Hallo', at })),
  };
}

describe('conversations', () => {
  it('counts what others wrote since you looked', () => {
    const chats = [chat('ada', 'bela', ['bela', 10], ['bela', 20], ['bela', 30])];
    const seen = new Map([[chatKey(['bela', 'ada']), 10]]);
    expect(conversations(chats, 'ada', seen)[0]).toMatchObject({ partner: 'bela', unread: 2 });
  });

  it('takes an answer as a sign that everything before was read', () => {
    const chats = [chat('ada', 'bela', ['bela', 10], ['ada', 20], ['bela', 30])];
    expect(conversations(chats, 'ada', new Map())[0].unread).toBe(1);
  });

  it('knows no partner in the chats of others', () => {
    const [read] = conversations([chat('ada', 'bela', ['ada', 10])], 'lea', new Map());
    expect(read.partner).toBeUndefined();
    expect(read.unread).toBe(1);
  });

  it('starts with the newest', () => {
    const chats = [chat('ada', 'bela', ['bela', 10]), chat('ada', 'cem', ['ada', 20])];
    expect(conversations(chats, 'ada', new Map()).map((c) => c.partner)).toEqual(['cem', 'bela']);
  });
});
