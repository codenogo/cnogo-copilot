"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ResponseStreamer = void 0;
class ResponseStreamer {
    stream;
    constructor(stream) {
        this.stream = stream;
    }
    heading(text) {
        this.stream.markdown(`## ${text}\n\n`);
    }
    markdown(text) {
        this.stream.markdown(text);
    }
    error(message) {
        this.stream.markdown(`\n**Error:** ${message}\n`);
    }
    progress(message) {
        this.stream.progress(message);
    }
    phase(phase, feature) {
        this.stream.markdown(`> Phase: **${phase}** | Feature: **${feature}**\n\n`);
    }
    code(language, code) {
        this.stream.markdown(`\n\`\`\`${language}\n${code}\n\`\`\`\n`);
    }
    button(title, command, args) {
        this.stream.button({
            command,
            title,
            arguments: args,
        });
    }
    artifact(type, summary) {
        this.stream.markdown(`\n**Artifact:** \`${type}\` — ${summary}\n`);
    }
    table(headers, rows) {
        this.stream.markdown(`\n| ${headers.join(' | ')} |\n`);
        this.stream.markdown(`| ${headers.map(() => '---').join(' | ')} |\n`);
        for (const row of rows) {
            this.stream.markdown(`| ${row.join(' | ')} |\n`);
        }
        this.stream.markdown('\n');
    }
}
exports.ResponseStreamer = ResponseStreamer;
//# sourceMappingURL=responseStreamer.js.map