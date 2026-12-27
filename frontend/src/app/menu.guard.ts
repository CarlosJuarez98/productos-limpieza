import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { LINKS, MORE_ONLY_LINKS } from './menu-links';
import { PermisosService } from './permisos.service';

/** Si el menú está oculto para el usuario, lo manda al primero que sí puede ver. */
export const menuGuard: CanActivateFn = (route) => {
  const permisos = inject(PermisosService);
  const router = inject(Router);
  const path = `/${route.routeConfig?.path ?? ''}`;
  return permisos.obtener().pipe(
    map(() => {
      if (permisos.permitido(path)) return true;
      const libre = [...LINKS, ...MORE_ONLY_LINKS].find((l) => permisos.permitido(l.path));
      return libre ? router.createUrlTree([libre.path]) : false;
    })
  );
};
