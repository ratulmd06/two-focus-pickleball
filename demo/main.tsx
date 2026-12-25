import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../app/globals.css';
import './demo.css';
import Home from '../app/page';
import * as stateApi from '../app/api/state/route';
import * as sharedApi from '../app/api/shared/route';
import { people, type PersonKey } from './people';
import { reset, start } from './workers';

const PERSON = 'two-focus-demo-person';
const current = (): PersonKey => {
  try {
    return localStorage.getItem(PERSON) === 'riley' ? 'riley' : 'sam';
  } catch {
    return 'sam';
  }
};

const person = current();
let offline = false;

// The hosted app gets these headers from its sign-in gateway. Here they come
// from the person picked in the bar at the top.
const routes = { '/api/state': stateApi, '/api/shared': sharedApi };
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, location.origin);
  const route = routes[url.pathname as keyof typeof routes];
  if (!route || url.origin !== location.origin) return realFetch(input, init);
  if (offline) throw new Error('You are offline. Changes will sync when you are back online.');
  const headers = new Headers(init?.headers);
  headers.set('oai-authenticated-user-id', people[person].id);
  headers.set('oai-authenticated-user-email', people[person].email);
  headers.set('oai-authenticated-user-full-name', people[person].name);
  const request = new Request(url, { ...init, headers });
  return request.method === 'POST' ? route.POST(request) : route.GET(request);
};

function DemoBar() {
  const [isOffline, setOffline] = useState(false);
  function choose(key: PersonKey) {
    try {
      localStorage.setItem(PERSON, key);
    } catch {
      return;
    }
    location.reload();
  }
  return (
    <aside className="demo-bar" aria-label="Demo controls">
      <p>
        Demo with made-up people. Nothing leaves your browser.{' '}
        <a href="https://github.com/ratulmd06/two-focus-pickleball">About this project</a>
      </p>
      <div>
        <span className="demo-people" role="group" aria-label="Who is using the app">
          {(Object.keys(people) as PersonKey[]).map((key) => (
            <button
              key={key}
              aria-pressed={key === person}
              disabled={isOffline && key !== person}
              onClick={() => key !== person && choose(key)}
            >
              {people[key].name}
            </button>
          ))}
        </span>
        <button
          aria-pressed={isOffline}
          onClick={() => {
            offline = !isOffline;
            setOffline(offline);
            if (!offline) window.dispatchEvent(new Event('online'));
          }}
        >
          {isOffline ? 'Go online' : 'Go offline'}
        </button>
        <button
          onClick={() => {
            reset();
            indexedDB.deleteDatabase('two-focus');
            location.reload();
          }}
        >
          Start over
        </button>
      </div>
    </aside>
  );
}

await start();
createRoot(document.getElementById('root')!).render(
  <>
    <DemoBar />
    <Home />
  </>,
);
