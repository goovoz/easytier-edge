import { SecurePeer } from "./wasm";
import { SERVER_PEER_ID } from "./core/constants";
import {
	type DurableObjectLocationHint,
	type EasyTierEnv,
	durableObjectName,
	readLocationHint,
	readServerConfig,
} from "./core/config";
import { errorMessage } from "./runtime/errors";

export { EasyTierServer } from "./server";

const DURABLE_OBJECT_NAME = "easytier-central-relay";

export default {
	async fetch(request: Request, env: EasyTierEnv): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/healthz" && request.method === "GET") {
			try {
				const config = readServerConfig(env);
				const locationHint = readLocationHint(env);
				const validator = new SecurePeer(
					config.localPrivateKey,
					config.localPublicKey,
					SERVER_PEER_ID,
				);
				validator.free();
				return Response.json(
					{
						ok: true,
						secure_mode: true,
						networks: config.rooms.size,
						location_hint: locationHint ?? "auto",
						durable_object: durableObjectName(DURABLE_OBJECT_NAME, locationHint),
					},
					{ headers: { "cache-control": "no-store" } },
				);
			} catch (error) {
				console.error("EasyTier configuration is invalid", {
					error: errorMessage(error),
				});
				return Response.json(
					{ ok: false, error: "invalid server configuration" },
					{ status: 503, headers: { "cache-control": "no-store" } },
				);
			}
		}

		if (url.pathname !== "/") return new Response("Not found", { status: 404 });
		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return new Response("Expected a WebSocket upgrade", {
				status: 426,
				headers: { Upgrade: "websocket" },
			});
		}
		let locationHint: DurableObjectLocationHint | undefined;
		try {
			readServerConfig(env);
			locationHint = readLocationHint(env);
		} catch (error) {
			console.error("EasyTier configuration is invalid", {
				error: errorMessage(error),
			});
			return new Response("Server configuration is invalid", { status: 503 });
		}

		const objectName = durableObjectName(DURABLE_OBJECT_NAME, locationHint);
		const stub =
			locationHint === undefined
				? env.EASYTIER_SERVER.getByName(objectName)
				: env.EASYTIER_SERVER.getByName(objectName, { locationHint });
		return stub.fetch(request);
	},
} satisfies ExportedHandler<EasyTierEnv>;
