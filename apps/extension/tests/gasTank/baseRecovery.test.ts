import test from "node:test";
import { exerciseBase } from "./baseExecutionFixture";

test("Base refill with a lost bundler receipt settles after restart without replay", t => exerciseBase(t,false,false,"restart"));
