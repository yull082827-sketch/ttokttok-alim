// 기능 스위치 (config/features.json). 빌드할 때만 읽는다. 브라우저 코드에서는 flag.ts 를 쓴다.
//   - 환경 변수 FEATURE_HOUSING=1 이면 켜짐 (맥에서 미리보기), 0 이면 꺼짐 (배포가 막혔을 때 청약만 빼고 다시 빌드)
//   - 파일이 없거나 깨졌으면 꺼짐
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type Feature = 'housing';

export function readFeature(name: Feature, file: string, env?: string): boolean {
  if (env === '1') return true;
  if (env === '0') return false;
  try {
    return JSON.parse(readFileSync(file, 'utf8'))[name] === true;
  } catch {
    return false;
  }
}

/** 청약·공공주택 기능. 운영자가 "청약 적용시켜줘"라고 하기 전에는 켜지 않는다 (OPERATIONS.md) */
export const housingOn = () => readFeature('housing', resolve(process.cwd(), 'config/features.json'), process.env.FEATURE_HOUSING);
