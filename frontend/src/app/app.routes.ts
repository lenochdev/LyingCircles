import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Lying Circles',
    loadComponent: () => import('./home/home').then((m) => m.Home),
  },
  {
    path: 'r/:code',
    title: 'Raum – Lying Circles',
    loadComponent: () => import('./room/room-page').then((m) => m.RoomPage),
  },
  {
    path: 's/:server/r/:code',
    title: 'Raum – Lying Circles',
    loadComponent: () => import('./room/room-page').then((m) => m.RoomPage),
  },
  { path: '**', redirectTo: '' },
];
