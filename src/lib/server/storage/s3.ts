import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadBucketCommand,
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
	S3ServiceException
} from '@aws-sdk/client-s3';
import type { Config } from '../config.ts';
import { assertKey, type Storage } from './index.ts';

type S3Config = Extract<Config['storage'], { driver: 's3' }>;

const isMissing = (e: unknown) =>
	e instanceof S3ServiceException &&
	(e.name === 'NoSuchKey' || e.name === 'NotFound' || e.$metadata.httpStatusCode === 404);

export class S3Storage implements Storage {
	readonly driver = 's3' as const;
	readonly client: S3Client;
	private readonly bucket: string;
	private readonly prefix: string;

	constructor(cfg: S3Config) {
		this.bucket = cfg.bucket;
		this.prefix = cfg.prefix ? cfg.prefix.replace(/\/+$/, '') + '/' : '';
		this.client = new S3Client({
			region: cfg.region,
			endpoint: cfg.endpoint,
			forcePathStyle: cfg.forcePathStyle,
			credentials:
				cfg.accessKeyId && cfg.secretAccessKey
					? { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey }
					: undefined
		});
	}

	private k(key: string): string {
		assertKey(key);
		return this.prefix + key;
	}

	async put(key: string, body: Uint8Array, contentType: string): Promise<void> {
		await this.client.send(
			new PutObjectCommand({
				Bucket: this.bucket,
				Key: this.k(key),
				Body: body,
				ContentType: contentType
			})
		);
	}

	async get(key: string): Promise<Uint8Array | null> {
		try {
			const r = await this.client.send(
				new GetObjectCommand({ Bucket: this.bucket, Key: this.k(key) })
			);
			return r.Body ? await r.Body.transformToByteArray() : new Uint8Array();
		} catch (e) {
			if (isMissing(e)) return null;
			throw e;
		}
	}

	async exists(key: string): Promise<boolean> {
		try {
			await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: this.k(key) }));
			return true;
		} catch (e) {
			if (isMissing(e)) return false;
			throw e;
		}
	}

	async delete(key: string): Promise<void> {
		await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.k(key) }));
	}

	async check(): Promise<{ ok: boolean; detail: string }> {
		try {
			await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
			return { ok: true, detail: `s3://${this.bucket}/${this.prefix}` };
		} catch (e) {
			return {
				ok: false,
				detail: `s3://${this.bucket}: ${(e as Error).name} ${(e as Error).message}`
			};
		}
	}
}
