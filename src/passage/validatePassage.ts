import Ajv2020 from "ajv/dist/2020";
import { Passage } from "@/passage/types";
import passageSchema from "@/passage/interlinear.schema.json";

const ajv = new Ajv2020({ allErrors: true });
const validate = ajv.compile<Passage>(passageSchema);

function assertPassage(data: unknown): Passage {
    if (!validate(data)) {
        throw new Error(ajv.errorsText(validate.errors, { separator: "; " }));
    }
    return data;
}

export { assertPassage };
