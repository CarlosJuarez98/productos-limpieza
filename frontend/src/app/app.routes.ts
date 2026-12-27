import { Routes } from '@angular/router';
import { VentasComponent } from './paginas/ventas/ventas.component';
import { EntradasComponent } from './paginas/entradas/entradas.component';
import { InventarioComponent } from './paginas/inventario/inventario.component';
import { CajaComponent } from './paginas/caja/caja.component';
import { CuentasDepositoComponent } from './paginas/cuentas-deposito/cuentas-deposito.component';
import { ApartadosComponent } from './paginas/apartados/apartados.component';
import { PreciosComponent } from './paginas/precios/precios.component';
import { PromocionesComponent } from './paginas/promociones/promociones.component';
import { CalcularPreciosComponent } from './paginas/calcular-precios/calcular-precios.component';
import { ListaPreciosComponent } from './paginas/lista-precios/lista-precios.component';
import { UsoCasaComponent } from './paginas/uso-casa/uso-casa.component';
import { TraspasosComponent } from './paginas/traspasos/traspasos.component';
import { InversionComponent } from './paginas/inversion/inversion.component';
import { SurtirComponent } from './paginas/surtir/surtir.component';
import { DomicilioComponent } from './paginas/domicilio/domicilio.component';
import { PublicidadComponent } from './paginas/publicidad/publicidad.component';
import { MensajeProductoComponent } from './paginas/mensaje-producto/mensaje-producto.component';
import { LoginComponent } from './paginas/login/login.component';
import { UsuariosComponent } from './paginas/usuarios/usuarios.component';
import { authGuard, guestGuard } from './auth.guard';
import { menuGuard } from './menu.guard';

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'ventas', component: VentasComponent, canActivate: [authGuard, menuGuard] },
  { path: 'domicilio', component: DomicilioComponent, canActivate: [authGuard, menuGuard] },
  { path: 'publicidad', component: PublicidadComponent, canActivate: [authGuard, menuGuard] },
  { path: 'mensaje-producto', component: MensajeProductoComponent, canActivate: [authGuard, menuGuard] },
  { path: 'entradas', component: EntradasComponent, canActivate: [authGuard, menuGuard] },
  { path: 'armar', redirectTo: 'entradas', pathMatch: 'full' },
  { path: 'surtir', component: SurtirComponent, canActivate: [authGuard, menuGuard] },
  { path: 'inventario', component: InventarioComponent, canActivate: [authGuard, menuGuard] },
  { path: 'uso-casa', component: UsoCasaComponent, canActivate: [authGuard, menuGuard] },
  { path: 'traspasos', component: TraspasosComponent, canActivate: [authGuard, menuGuard] },
  { path: 'caja', component: CajaComponent, canActivate: [authGuard, menuGuard] },
  { path: 'cuentas-deposito', component: CuentasDepositoComponent, canActivate: [authGuard, menuGuard] },
  { path: 'apartados', component: ApartadosComponent, canActivate: [authGuard, menuGuard] },
  { path: 'inversion', component: InversionComponent, canActivate: [authGuard, menuGuard] },
  { path: 'usuarios', component: UsuariosComponent, canActivate: [authGuard, menuGuard] },
  { path: 'precios', component: PreciosComponent, canActivate: [authGuard, menuGuard] },
  { path: 'promociones', component: PromocionesComponent, canActivate: [authGuard, menuGuard] },
  { path: 'calcular-precios', component: CalcularPreciosComponent, canActivate: [authGuard, menuGuard] },
  { path: 'lista-precios', component: ListaPreciosComponent, canActivate: [authGuard, menuGuard] },
];
