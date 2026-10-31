import { Pipe, PipeTransform } from '@angular/core';
import { Level } from '../api/types';

/** The names of the levels, the same as on the iPhone. Null means every level. */
@Pipe({ name: 'levelLabel' })
export class LevelLabelPipe implements PipeTransform {
  transform(level: Level | null): string {
    switch (level) {
      case 1:
        return $localize`:@@level.basic:Basic`;
      case 2:
        return $localize`:@@level.intermediate:Intermediate`;
      case 3:
        return $localize`:@@level.advanced:Advanced`;
      default:
        return $localize`:@@level.all:All levels`;
    }
  }
}
