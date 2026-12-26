import { app } from "./app";
import { env } from "./shared/config/env";

app.listen(env.PORT, () => {
  console.log(`Sneakery backend listening on port ${env.PORT}`);
});
