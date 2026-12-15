/**
 * Server side transcripts.
 *
 * A `@Chat` route is stateless — the caller sends the whole conversation every time — so without this
 * the history lives only in the browser and a caller can send anything as it. Storing the turns lets
 * the service check a request against what was **actually said**, and gives an approval round trip
 * somewhere to keep pending state between the two HTTP calls it spans.
 *
 * The transcript is stored as a JSON string of the UI message array rather than as a nested document:
 * converting to model messages is the SDK's job at call time, and storing the converted form would
 * throw away the part ids `useChat` needs to render the conversation.
 */

import {randomUUID} from "crypto";
import {Inject, Injectable} from "@typeix/resty";
import {Conversation} from "@app/modules/data-store/entity/conversation.entity";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";

@Injectable()
export class ConversationService {

  @Inject() private readonly mongoDataSource: MongoDataSource;

  /**
   * Open a new conversation and return its id.
   *
   * @param owner the caller who owns the transcript
   * @param model the model it will be held with
   * @returns the generated conversation id
   */
  async open(owner: string, model: string): Promise<string> {
    const conversationId = randomUUID();
    const repository = await this.mongoDataSource.repository(Conversation);
    if (repository !== undefined) {
      await repository.save(<Conversation>{
        conversationId,
        owner,
        model,
        messages: "[]",
        turns: 0,
        tokens: 0,
        state: "open"
      });
    }
    return conversationId;
  }

  /**
   * Read one conversation.
   *
   * @param conversationId the id to look up
   * @param owner the caller it must belong to; a mismatch reads as "not found" rather than as a 403,
   *               because confirming that an id exists would leak it
   * @returns the conversation, or `undefined`
   */
  async find(conversationId: string, owner: string): Promise<Conversation | undefined> {
    const repository = await this.mongoDataSource.repository(Conversation);
    if (repository === undefined) {
      return undefined;
    }
    return await repository.findOne({
      where: {conversationId, owner}
    });
  }

  /**
   * Append one turn and charge its tokens to the conversation.
   *
   * @param conversation the conversation to update
   * @param messages the transcript to store
   * @param tokens tokens this turn cost
   */
  async append(conversation: Conversation, messages: Array<any>, tokens: number): Promise<Conversation> {
    conversation.messages = JSON.stringify(messages ?? []);
    conversation.turns = Number(conversation.turns ?? 0) + 1;
    conversation.tokens = Number(conversation.tokens ?? 0) + tokens;
    const repository = await this.mongoDataSource.repository(Conversation);
    return repository === undefined ? conversation : await repository.save(conversation);
  }

  /**
   * Close a conversation so it stops accepting turns.
   *
   * @param conversation the conversation to close
   */
  async close(conversation: Conversation): Promise<Conversation> {
    conversation.state = "closed";
    const repository = await this.mongoDataSource.repository(Conversation);
    return repository === undefined ? conversation : await repository.save(conversation);
  }
}
