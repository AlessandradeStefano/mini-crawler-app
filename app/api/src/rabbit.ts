import { Channel, connect } from "amqplib";

export type RabbitConnection = {
  createChannel(): Promise<Channel>;
  close(): Promise<void>;
};

export interface RabbitContext {
  connection: RabbitConnection;
  channel: Channel;
}

export async function connectRabbit(url: string): Promise<RabbitContext> {
  const connection = (await connect(url)) as RabbitConnection;
  const channel = await connection.createChannel();

  await channel.assertExchange("crawl", "direct", { durable: true });
  await channel.assertExchange("crawl.dlx", "direct", { durable: true });

  await channel.assertQueue("crawl.requests", {
    durable: true,
    deadLetterExchange: "crawl.dlx",
    deadLetterRoutingKey: "crawl.dead"
  });
  await channel.bindQueue("crawl.requests", "crawl", "crawl.requests");

  await channel.assertQueue("crawl.dead", { durable: true });
  await channel.bindQueue("crawl.dead", "crawl.dlx", "crawl.dead");

  return { connection, channel };
}

export function publishCrawlRequest(channel: Channel, payload: unknown, attempts = 0) {
  const body = Buffer.from(JSON.stringify(payload));
  channel.publish("crawl", "crawl.requests", body, {
    contentType: "application/json",
    persistent: true,
    headers: { "x-attempts": attempts }
  });
}
