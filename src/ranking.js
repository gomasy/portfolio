// The leaderboard in the game panel. Without the API it stays hidden.

import { load, save } from './storage';

const API = process.env.FISH_API ?? 'https://api.gomasy.jp/v1/fish';
const STORAGE_KEY = 'fish-name';

const request = async (path, options) => {
    const response = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(8000), ...options });
    if (!response.ok) throw new Error(response.status);
    return response.json();
};

export default function ranking(panel) {
    const section = panel.querySelector('.ranking');
    const form = section.querySelector('form');
    const input = form.querySelector('input');
    const message = section.querySelector('p');
    const list = section.querySelector('ol');
    let round; // answers for an older one are dropped

    const render = (scores) => {
        list.replaceChildren(...scores.map(({ name, score }) => {
            const item = document.createElement('li');
            const label = document.createElement('span');
            const points = document.createElement('b');
            label.textContent = name ?? 'Anonymous';
            points.textContent = score;
            item.append(label, points);
            return item;
        }));
        section.hidden = false;
    };

    const hide = () => {
        round = undefined;
        section.hidden = true;
        message.textContent = '';
    };

    const begin = () => {
        hide();
        round = {
            // a larger window holds more fish, so each has its own board
            board: window.matchMedia('(max-width: 59.99rem)').matches ? 'small' : 'large',
            id: request('rounds', { method: 'POST' }).then((body) => body.round).catch(() => null),
        };
    };

    const finish = async (score) => {
        const current = round;
        try {
            const [id, scores] = await Promise.all([current.id, request(`scores?board=${current.board}`)]);
            if (current !== round) return;
            current.score = score;
            form.hidden = !id || score < 1;
            input.value = load(STORAGE_KEY) ?? '';
            render(scores);
        } catch {}
    };

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const current = round;
        const name = input.value;
        message.textContent = '';
        try {
            const { rank, scores } = await request('scores', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ round: await current.id, board: current.board, name, score: current.score }),
            });
            save(STORAGE_KEY, name);
            if (current !== round) return;
            if (form.contains(document.activeElement)) panel.focus({ preventScroll: true });
            form.hidden = true;
            message.textContent = `You placed #${rank}`;
            render(scores);
        } catch {
            if (current === round) message.textContent = 'Could not save';
        }
    });

    return { begin, finish, hide };
}
