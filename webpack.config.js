// noinspection WebpackConfigHighlighting

const path = require("path");
//const fs = require("fs");
const CopyWebpackPlugin = require("copy-webpack-plugin");


module.exports = {
    devtool: false,
    devServer: {
        port: 3000,
        static: [
            {
                directory:path.resolve(__dirname, "dist")
            },
            {
                directory: path.resolve(__dirname)
            }
        ],
        server: 'https',
        open: {
            target: 'widget.html'
        }
    },
    entry: {
        widget: "./src/widget.tsx",
        configuration: "./src/configuration.tsx",
    },
    output: {
        filename: "[name].js"
    },
    resolve: {
        extensions: [".ts", ".tsx", ".js"],
        alias: {
            "azure-devops-extension-sdk": path.resolve("node_modules/azure-devops-extension-sdk")
        },
    },
    stats: {
        warnings: false
    },
    module: {
        rules: [
            {
                test: /\.tsx?$/,
                loader: "ts-loader"
            },
            {
                test: /\.scss$/,
                use: ["style-loader", "css-loader", "azure-devops-ui/buildScripts/css-variables-loader", "sass-loader"]
            },
            {
                test: /\.css$/,
                use: ["style-loader", "css-loader"],
            },
            {
                test: /\.html$/,
                loader: "file-loader"
            },
            {
                test: /\.woff2?$/i,
                type: 'asset/resource',
            }
        ]
    },
    plugins: [
        new CopyWebpackPlugin({
            patterns: [
                // build-details is an unfinished dialog that nothing opens yet
                { from: "**/*.html", context: "src", globOptions: { ignore: ["**/build-details.html"] } },
                { from: "**/*.css", context: "src" },
                { from: "**/*.scss", context: "src" }
            ]
        })
    ]
};
