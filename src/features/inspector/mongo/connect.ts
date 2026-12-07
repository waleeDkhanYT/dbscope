import "server-only";
import { MongoClient, type MongoClientOptions } from "mongodb";
import type { ParsedMongoConfig } from "@/server/security";

export async function withMongoClient<T>(
  parsed: ParsedMongoConfig,
  fn: (client: MongoClient) => Promise<T>
): Promise<T> {
  const hostUri = parsed.srv
    ? `mongodb+srv://${parsed.hosts[0]?.host ?? ""}`
    : `mongodb://${parsed.hosts.map((h) => `${h.host}:${h.port}`).join(",")}`;

  const options: MongoClientOptions = {
    auth: {
      username: parsed.user,
      password: parsed.password,
    },
    maxPoolSize: 1,
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    socketTimeoutMS: 15000,
    tls: true,
    retryWrites: false,
    readPreference: parsed.readPreference ?? "primaryPreferred",
    appName: "dbscope",
    ...(parsed.authSource ? { authSource: parsed.authSource } : {}),
    ...(parsed.replicaSet ? { replicaSet: parsed.replicaSet } : {}),
    ...(parsed.w ? { w: parsed.w === "majority" ? "majority" : Number(parsed.w) || 1 } : {}),
  };

  const client = new MongoClient(hostUri, options);
  try {
    await client.connect();
    return await fn(client);
  } finally {
    await client.close().catch(() => {});
  }
}
