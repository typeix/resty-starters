import {ChatPolicy} from "@app/services/chat-policy.service";
import {ChatChannel} from "@app/data-store/entities/chat-channel.entity";
import {ChatThread} from "@app/data-store/entities/chat-thread.entity";

/**
 * `ChatPolicy` is the single gate REST, `@OnSubscribe` and the STOMP handlers
 * all ask. Its collaborators are stubbed here so every visibility combination
 * can be exercised without a database: the matrix is small, the consequences of
 * getting it wrong are not.
 */
function policyWith(options: {
  channels?: Array<Partial<ChatChannel>>;
  threads?: Array<Partial<ChatThread>>;
  channelMembers?: Array<number>;
  threadMembers?: Array<number>;
}): ChatPolicy {
  const channels = options.channels ?? [];
  const threads = options.threads ?? [];
  const channelMembers = options.channelMembers ?? [];
  const threadMembers = options.threadMembers ?? [];

  const channelsService = {
    findById: async (id: number) => channels.find(c => c.id === id) ?? null,
    requireById: async (id: number) => {
      const channel = channels.find(c => c.id === id);
      if (!channel) {
        throw Object.assign(new Error("channel not found"), {code: 404});
      }
      return channel;
    },
    isMember: async (_channelId: number, userId: number) => channelMembers.includes(userId)
  };
  const threadsService = {
    findById: async (id: number) => threads.find(t => t.id === id) ?? null,
    requireById: async (id: number) => {
      const thread = threads.find(t => t.id === id);
      if (!thread) {
        throw Object.assign(new Error("thread not found"), {code: 404});
      }
      return thread;
    },
    isMember: async (_threadId: number, userId: number) => threadMembers.includes(userId)
  };

  const policy = new ChatPolicy();
  Object.assign(policy, {channelsService, threadsService});
  return policy;
}

const publicChannel = {id: 1, visibility: "public" as const};
const privateChannel = {id: 2, visibility: "private" as const};
const publicThread = {id: 10, channelId: 1, visibility: "public" as const};
const privateThread = {id: 11, channelId: 1, visibility: "private" as const};
const privateThreadInPrivateChannel = {id: 12, channelId: 2, visibility: "private" as const};
const publicThreadInPrivateChannel = {id: 13, channelId: 2, visibility: "public" as const};

describe("ChatPolicy", () => {

  describe("channels", () => {
    it("lets anyone read a public channel", async () => {
      const policy = policyWith({channels: [publicChannel]});
      expect(await policy.canReadChannel(publicChannel as ChatChannel, 99)).toBe(true);
    });

    it("restricts a private channel to its members", async () => {
      const policy = policyWith({channels: [privateChannel], channelMembers: [7]});
      expect(await policy.canReadChannel(privateChannel as ChatChannel, 7)).toBe(true);
      expect(await policy.canReadChannel(privateChannel as ChatChannel, 8)).toBe(false);
    });

    it("refuses a missing channel or an anonymous caller", async () => {
      const policy = policyWith({channels: [publicChannel]});
      expect(await policy.canReadChannel(null, 1)).toBe(false);
      expect(await policy.canReadChannel(publicChannel as ChatChannel, 0)).toBe(false);
    });
  });

  describe("threads", () => {
    it("lets a channel reader read a public thread", async () => {
      const policy = policyWith({channels: [publicChannel], threads: [publicThread]});
      expect(await policy.canReadThread(publicThread as ChatThread, 5)).toBe(true);
    });

    it("restricts a private thread to its member list, whatever the channel says", async () => {
      const policy = policyWith({
        channels: [publicChannel],
        threads: [privateThread],
        threadMembers: [5]
      });
      expect(await policy.canReadThread(privateThread as ChatThread, 5)).toBe(true);
      expect(await policy.canReadThread(privateThread as ChatThread, 6)).toBe(false);
    });

    it("keeps a public thread in a private channel private", async () => {
      /** the thread follows the channel: a non-member still cannot read it */
      const policy = policyWith({
        channels: [privateChannel],
        threads: [publicThreadInPrivateChannel],
        channelMembers: [5]
      });
      expect(await policy.canReadThread(publicThreadInPrivateChannel as ChatThread, 5)).toBe(true);
      expect(await policy.canReadThread(publicThreadInPrivateChannel as ChatThread, 6)).toBe(false);
    });

    it("keeps a private thread private inside a private channel", async () => {
      const policy = policyWith({
        channels: [privateChannel],
        threads: [privateThreadInPrivateChannel],
        channelMembers: [5, 6],
        threadMembers: [5]
      });
      expect(await policy.canReadThread(privateThreadInPrivateChannel as ChatThread, 5)).toBe(true);
      expect(await policy.canReadThread(privateThreadInPrivateChannel as ChatThread, 6)).toBe(false);
    });

    it("refuses a missing thread or an anonymous caller", async () => {
      const policy = policyWith({channels: [publicChannel], threads: [publicThread]});
      expect(await policy.canReadThread(null, 1)).toBe(false);
      expect(await policy.canReadThread(publicThread as ChatThread, 0)).toBe(false);
    });
  });

  describe("assertions", () => {
    it("throws 403 for a private channel", async () => {
      const policy = policyWith({channels: [privateChannel]});
      await expect(policy.assertReadChannel(2, 1)).rejects.toMatchObject({code: 403});
    });

    it("throws 403 for a private thread", async () => {
      const policy = policyWith({channels: [publicChannel], threads: [privateThread]});
      await expect(policy.assertReadThread(11, 1)).rejects.toMatchObject({code: 403});
    });

    it("returns the resource when allowed", async () => {
      const policy = policyWith({channels: [publicChannel]});
      expect((await policy.assertReadChannel(1, 1)).id).toEqual(1);
    });
  });

  describe("subscriptions", () => {
    it("maps a channel destination to the channel rule", async () => {
      const policy = policyWith({channels: [publicChannel, privateChannel], channelMembers: [7]});
      expect(await policy.canSubscribe("/topic/channel.1", 99)).toBe(true);
      expect(await policy.canSubscribe("/topic/channel.2", 7)).toBe(true);
      expect(await policy.canSubscribe("/topic/channel.2", 8)).toBe(false);
    });

    it("maps a thread destination to the thread rule", async () => {
      const policy = policyWith({
        channels: [publicChannel],
        threads: [privateThread],
        threadMembers: [5]
      });
      expect(await policy.canSubscribe("/topic/thread.11", 5)).toBe(true);
      expect(await policy.canSubscribe("/topic/thread.11", 6)).toBe(false);
    });

    it("refuses a destination it does not recognise", async () => {
      const policy = policyWith({channels: [publicChannel]});
      expect(await policy.canSubscribe("/topic/anything", 1)).toBe(false);
      expect(await policy.canSubscribe("/queue/jobs", 1)).toBe(false);
      expect(await policy.canSubscribe("", 1)).toBe(false);
    });

    it("refuses a destination for an unknown resource", async () => {
      const policy = policyWith({channels: [publicChannel]});
      expect(await policy.canSubscribe("/topic/channel.99", 1)).toBe(false);
    });
  });

  describe("destinations", () => {
    it("builds the same strings the subscription guard parses", async () => {
      expect(ChatPolicy.channelDestination(3)).toEqual("/topic/channel.3");
      expect(ChatPolicy.threadDestination(4)).toEqual("/topic/thread.4");
    });
  });
});
