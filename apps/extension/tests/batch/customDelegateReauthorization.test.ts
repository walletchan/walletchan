import test from "node:test";
import { assertAuthorizationOrder, assertCanonicalRepairPolicy } from "../helpers/delegateAuthorization";

test("automatic EIP-7702 repair is canonical-default-only", assertCanonicalRepairPolicy);
test("regular atomic paths gate every authorization tuple", assertAuthorizationOrder);
