import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

import { FileEntity, Sample } from '../types';

const JSON_INDENT: number = 2;

/**
 * Repository root. The scripts run from the tsc output, dist/<dir>/<file>.js, so it is two levels up.
 */
export const ROOT_DIR: string = path.join(__dirname, '..', '..');

/**
 * Read the samples directory and return an array of samples
 * @param dirPath Sample directory path
 */
export function readJSONFiles(dirPath: string): FileEntity[] {
  /**
   * The sample directory contains language directories (en, fr)
   */
  const countriesDir: string[] = readdirSync(dirPath);
  const samples: FileEntity[] = [];
  /**
   * For each country, read JSON files and push it in an array
   */
  for (const country of countriesDir) {
    const filePath: string = `${dirPath}${country}`;
    if (!statSync(filePath).isDirectory()) {
      continue;
    }
    const jsonsInDirectory: string[] = readdirSync(filePath);
    jsonsInDirectory.forEach((filename: string) => {
      const sample: Buffer = readFileSync(path.join(filePath, filename));
      const extension: string = filename.split('.')[1];

      if (extension !== 'json') {
        return;
      }

      samples.push({
        filename: `${country}/${filename}`,
        sample: JSON.parse(sample.toString()) as Sample,
      });
    });
  }
  console.log(samples);
  return samples;
}

/**
 * Ensure the directory of a file path exist
 * @param filePath the file to be created
 */
export function ensureDir(filePath: string): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
}

/**
 * Rewrite JSON samples with the refresh data
 * @param fileEntities Refresh sample file with file names
 * @param dirPath Samples directory path
 */
export function writeJSONFiles(fileEntities: FileEntity<unknown>[], dirName: string): void {
  fileEntities.forEach((fileEntity: FileEntity<unknown>) => {
    const filepath: string = `${dirName}/${fileEntity.filename}`;

    ensureDir(filepath);
    writeFileSync(filepath, JSON.stringify(fileEntity.sample, null, JSON_INDENT));
  });
}

/**
 * Generate a random string
 * @param length Length of the generated random string
 */
export function makeId(length: number): string {
  let result: string = '';
  const characters: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const charactersLength: number = characters.length;
  for (let i: number = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }

  return result;
}
