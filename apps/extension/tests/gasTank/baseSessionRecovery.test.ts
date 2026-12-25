import test from "node:test";
import { exerciseBase } from "./baseExecutionFixture";

test("Base refill with a lost bundler receipt settles in the same session after approval expiry without replay", t => exerciseBase(t,false,false,"session"));
