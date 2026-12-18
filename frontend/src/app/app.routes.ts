import { Routes } from '@angular/router';
import { PageKey } from './core/page-title';

/** Titles are keys under core.pageTitle in public/i18n, see core/page-title.ts. */
const title = (key: PageKey) => key;

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: title('home'),
    loadComponent: () => import('./home/home').then((m) => m.Home),
  },
  {
    path: 'r/:code',
    title: title('room'),
    loadComponent: () => import('./room/room-page').then((m) => m.RoomPage),
  },
  {
    path: 's/:server/r/:code',
    title: title('room'),
    loadComponent: () => import('./room/room-page').then((m) => m.RoomPage),
  },
  { path: '**', redirectTo: '' },
];
