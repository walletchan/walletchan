import test from "node:test";
import { assertAuthorizationOrder } from "../helpers/delegateAuthorization";

test("cross-dapp atomic paths gate every authorization tuple", assertAuthorizationOrder);
