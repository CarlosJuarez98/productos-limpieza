import { Directive, ElementRef, HostListener, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { formatDineroLive, formatDineroModelo, parseDinero } from './dinero.util';

/**
 * Campos de dinero: el $ no desaparece al escribir y se respetan comas.
 * Ejemplo: $1,293.55
 */
@Directive({
  selector: 'input[appDinero]',
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DineroDirective),
      multi: true,
    },
  ],
})
export class DineroDirective implements ControlValueAccessor {
  private onChange: (v: number | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private writing = false;

  constructor(private el: ElementRef<HTMLInputElement>) {}

  writeValue(value: unknown): void {
    const input = this.el.nativeElement;
    this.writing = true;
    input.value = formatDineroModelo(value);
    this.writing = false;
  }

  registerOnChange(fn: (v: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.el.nativeElement.disabled = disabled;
  }

  @HostListener('focus')
  onFocus(): void {
    const input = this.el.nativeElement;
    if (!input.value) {
      input.value = '$';
      queueMicrotask(() => {
        const pos = input.value.length;
        input.setSelectionRange(pos, pos);
      });
    }
  }

  @HostListener('input')
  onInput(): void {
    if (this.writing) return;
    this.applyFromDom(false);
  }

  @HostListener('blur')
  onBlur(): void {
    this.applyFromDom(true);
    this.onTouched();
  }

  @HostListener('keydown', ['$event'])
  onKeydown(ev: KeyboardEvent): void {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key;
    if (k.length !== 1) return;
    if (/^\d$/.test(k)) return;
    if (k === ',') {
      // Las comas de miles las pone el formato.
      ev.preventDefault();
      return;
    }
    if (k === '.') {
      if (!this.el.nativeElement.value.includes('.')) return;
      ev.preventDefault();
      return;
    }
    if (k === '$') {
      ev.preventDefault();
      return;
    }
    ev.preventDefault();
  }

  private applyFromDom(pad: boolean): void {
    const input = this.el.nativeElement;
    const start = input.selectionStart ?? input.value.length;
    const digitsBefore = this.digitCount(input.value.slice(0, start));
    const hadDotBefore = input.value.slice(0, start).includes('.');
    const focused = typeof document !== 'undefined' && document.activeElement === input;
    const formatted = formatDineroLive(input.value, {
      pad,
      keepDollar: focused && !pad,
    });
    if (input.value !== formatted) {
      input.value = formatted;
      const pos = this.caretFromDigits(formatted, digitsBefore, hadDotBefore);
      try {
        input.setSelectionRange(pos, pos);
      } catch {
        /* readonly */
      }
    } else if (!formatted && focused && !pad) {
      input.value = '$';
    }
    const n = parseDinero(input.value);
    this.onChange(n);
  }

  private digitCount(s: string): number {
    return (s.match(/\d/g) || []).length;
  }

  private caretFromDigits(formatted: string, digits: number, afterDot: boolean): number {
    if (!formatted) return 0;
    if (digits <= 0) return formatted.startsWith('$') ? 1 : 0;
    let seen = 0;
    for (let i = 0; i < formatted.length; i++) {
      if (/\d/.test(formatted[i])) {
        seen++;
        if (seen >= digits) {
          let pos = i + 1;
          if (afterDot && formatted[pos] === '.') pos++;
          return pos;
        }
      }
    }
    return formatted.length;
  }
}
