import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import NewAnswer from "./components/answer/NewAnswer";

jest.mock("socket.io-client", () => ({
    io: jest.fn(() => ({ on: jest.fn(), disconnect: jest.fn() })),
}));

const topics = [
    {
        id: 1, name: "Climate Change", slug: "climate-change", category: "Climate & Environment",
        category_slug: "climate-environment", description: "Explore climate solutions.",
        sort_order: 1, question_count: 1,
    },
    {
        id: 4, name: "Great Minds", slug: "great-minds", category: "Great Minds & Leaders",
        category_slug: "great-minds", subgroup: "Science & War", description: "Learn from impactful ideas.",
        sort_order: 4, question_count: 0,
    },
    { id: 3, name: "Other", slug: "other", category: "Other", category_slug: "other", question_count: 0 },
    { id: 2, name: "General", slug: "general", category_slug: "other", question_count: 0 },
];
const questions = [{
    id: 7,
    title: "How can we reduce emissions?",
    description: "Looking for practical community ideas.",
    created_at: "2026-10-18T10:00:00.000Z",
    author: "Amina",
    topic_id: 1,
    topic_name: "Climate Change",
    topic_slug: "climate-change",
    answer_count: 0,
}];

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("user", JSON.stringify({
        id: 4,
        username: "Tester",
        token: "persisted-token",
        role: "USER",
        approvalStatus: "APPROVED",
    }));
    window.history.replaceState({}, "", "/");
    global.fetch = jest.fn((url) => {
        if (String(url).endsWith("/api/auth/session")) {
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                    id: 4,
                    role: "USER",
                    approvalStatus: "APPROVED",
                    groupId: 1,
                }),
            });
        }
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(String(url).includes("/api/topics") ? topics : questions),
        });
    });
});

afterEach(() => {
    jest.clearAllMocks();
});

test("renders questions and filters the feed with the header search", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "How can we reduce emissions?" })).toBeInTheDocument();
    expect(screen.getAllByText("Climate Change").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText("Search questions, topics, people"), {
        target: { value: "emissions" },
    });
    expect(screen.getByRole("heading", { name: "How can we reduce emissions?" })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Search questions, topics, people"), {
        target: { value: "nothing matches" },
    });
    expect(screen.getByRole("heading", { name: "No matching questions" })).toBeInTheDocument();
});

test("protected routes redirect visitors to Sign In", () => {
    localStorage.clear();
    window.history.replaceState({}, "", "/question/16");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Sign In to Discussion Platform" })).toBeInTheDocument();
});

test("visitors can register from Sign In and the navigation has no Join button", async () => {
    localStorage.clear();
    window.history.replaceState({}, "", "/");
    render(<App />);

    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.queryByText("Join")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Sign In" }));
    fireEvent.click(await screen.findByRole("link", { name: "Register here" }));

    expect(await screen.findByRole("heading", { name: "Create Your Account" })).toBeInTheDocument();
});

test("registration loads groups and submits the selected database ID", async () => {
    const groups = Array.from({ length: 20 }, (_, index) => ({
        id: index + 1,
        name: `Group ${index + 1}`,
    }));
    global.fetch = jest.fn((url, options = {}) => {
        if (String(url) === "/api/groups") {
            return Promise.resolve({
                ok: true,
                status: 200,
                headers: { get: () => "application/json; charset=utf-8" },
                json: () => Promise.resolve({ groups }),
            });
        }
        if (String(url) === "/api/auth/register") {
            return Promise.resolve({
                ok: true,
                status: 201,
                json: () => Promise.resolve({
                    message: "Registration submitted. Your account is awaiting administrator approval.",
                }),
            });
        }
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(String(url).includes("/api/topics") ? topics : questions),
        });
    });

    render(<App />);
    fireEvent.click(screen.getByRole("link", { name: "Sign In" }));
    fireEvent.click(await screen.findByRole("link", { name: "Register here" }));

    const groupSelect = await screen.findByLabelText(/Group/);
    expect(await screen.findByRole("option", { name: "Group 20" })).toBeInTheDocument();
    expect(groupSelect.options).toHaveLength(21);
    await userEvent.selectOptions(groupSelect, "1");
    expect(groupSelect).toHaveValue("1");

    fireEvent.change(screen.getByLabelText(/First Name/), { target: { value: "Registration" } });
    fireEvent.change(screen.getByLabelText(/Last Name/), { target: { value: "Tester" } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "registration-tester@example.com" } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: "valid-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    await waitFor(() => {
        const registration = global.fetch.mock.calls.find(([url]) => String(url) === "/api/auth/register");
        expect(registration).toBeDefined();
        expect(JSON.parse(registration[1].body)).toEqual({
            first_name: "Registration",
            last_name: "Tester",
            email: "registration-tester@example.com",
            group_id: 1,
            password: "valid-password",
        });
    });
});

test("restores the authenticated navigation from a persisted session", () => {
    localStorage.setItem("user", JSON.stringify({
        id: 4, username: "Tester", token: "persisted-token", role: "USER", approvalStatus: "APPROVED",
    }));

    render(<App />);

    expect(screen.getByRole("button", { name: "Sign Out" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign In" })).not.toBeInTheDocument();
});

test("switches to Amharic and persists the language selection", async () => {
    render(<App />);

    const languageButton = screen.getByRole("button", { name: "Select language" });
    fireEvent.click(languageButton);
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /አማ አማርኛ/ }));

    expect(localStorage.getItem("discussion-language")).toBe("am");
    expect(document.documentElement.lang).toBe("am");
    expect(screen.getByRole("link", { name: "መነሻ" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ቋንቋ ይምረጡ" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ቋንቋ ይምረጡ" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /ENG English/ }));

    expect(localStorage.getItem("discussion-language")).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("link", { name: "Home" })).toBeInTheDocument();
});

test("successful sign in updates the shared navigation and sign out clears the session", async () => {
    global.fetch = jest.fn((url) => {
        if (String(url).endsWith("/api/auth/session")) {
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                    id: 4,
                    role: "USER",
                    approvalStatus: "APPROVED",
                    groupId: 1,
                }),
            });
        }
        if (String(url).endsWith("/api/auth/login")) {
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                    token: "approved-token",
                    id: 4,
                    username: "Tester",
                    role: "USER",
                    approvalStatus: "APPROVED",
                }),
            });
        }
        if (String(url).endsWith("/api/auth/logout")) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ message: "Signed out." }) });
        }
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(String(url).includes("/api/topics") ? topics : questions),
        });
    });

    render(<App />);
    fireEvent.click(screen.getByRole("link", { name: "Sign In" }));
    fireEvent.change(await screen.findByPlaceholderText("Email"), { target: { value: "user@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "valid-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByRole("button", { name: "Sign Out" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign In" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(await screen.findByRole("link", { name: "Sign In" })).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem("user")).toBeNull());

    const logoutCall = global.fetch.mock.calls.find(([url]) => String(url).endsWith("/api/auth/logout"));
    expect(logoutCall[1].headers.Authorization).toBe("Bearer approved-token");
});

test("opens the categorized topics page from the left navigation", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("link", { name: "Topics" }));

    expect(await screen.findByRole("heading", { name: "Explore topics" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Climate & Environment" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Climate Change/ })
        .some((link) => link.getAttribute("href") === "/topic/climate-change")).toBe(true);
    expect(screen.queryByText("General")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Popular topics" })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Popular topics" }).closest(".right-sidebar")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Science & War" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ask in Great Minds & Leaders" }))
        .toHaveAttribute("href", "/ask?category=great-minds");
    expect(screen.queryByRole("link", { name: /Learn from impactful ideas/ })).not.toBeInTheDocument();
});

test("opens a category-level question composer without person selection", async () => {
    localStorage.setItem("user", JSON.stringify({ id: 4, username: "Tester", token: "test-token" }));
    window.history.replaceState({}, "", "/ask?category=great-minds");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Ask in Great Minds & Leaders" })).toBeInTheDocument();
    await screen.findByRole("option", { name: "Great Minds" });
    await waitFor(() => expect(screen.getByLabelText(/Topic/)).toHaveValue("4"));
    expect(screen.queryByRole("option", { name: /Elon Musk|Nelson Mandela|Rosa Parks/i })).not.toBeInTheDocument();
});

test("asks a question with a custom topic when Other is selected", async () => {
    localStorage.setItem("user", JSON.stringify({ id: 4, username: "Tester", token: "test-token" }));
    const createdQuestion = {
        ...questions[0],
        id: 50,
        title: "Question about solar pumps",
        topic_name: "Other",
        topic_slug: "other",
        custom_topic: "Solar pumps",
    };
    global.fetch = jest.fn((url, options = {}) => {
        if (String(url).includes("/api/topics")) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve(topics) });
        }
        if (String(url).endsWith("/api/questions") && options.method === "POST") {
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ questionId: 50 }) });
        }
        if (String(url).endsWith("/api/questions/50")) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve(createdQuestion) });
        }
        if (String(url).endsWith("/api/answers/50")) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve(questions) });
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Ask question" }));
    await screen.findByRole("option", { name: /Other/ });
    await userEvent.selectOptions(await screen.findByLabelText(/Topic/), "3");
    fireEvent.change(await screen.findByLabelText(/Your topic/), { target: { value: "Solar pumps" } });
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Question about solar pumps" } });
    fireEvent.change(screen.getByLabelText(/Details/), { target: { value: "Looking for practical advice." } });
    fireEvent.click(screen.getByRole("button", { name: "Post question" }));

    expect(await screen.findByRole("heading", { name: "Question about solar pumps" })).toBeInTheDocument();
    const postCall = global.fetch.mock.calls.find(([url, options]) =>
        String(url).endsWith("/api/questions") && options.method === "POST"
    );
    expect(JSON.parse(postCall[1].body)).toMatchObject({
        topic_id: 3,
        custom_topic: "Solar pumps",
        description: "Looking for practical advice.",
    });
    expect(postCall[1].headers.Authorization).toBe("Bearer test-token");
});

test("answer submission sends the authenticated user's token", async () => {
    global.fetch = jest.fn(() => Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ answerId: 91 }),
    }));
    const onAnswerPosted = jest.fn();
    render(<NewAnswer
        questionId={83}
        currentUser={{ id: 4, username: "Tester", token: "test-token" }}
        onAnswerPosted={onAnswerPosted}
    />);

    fireEvent.change(screen.getByPlaceholderText("Write your answer..."), {
        target: { value: "An authenticated answer." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Post Answer" }));

    await waitFor(() => expect(onAnswerPosted).toHaveBeenCalledTimes(1));
    const answerCall = global.fetch.mock.calls[0];
    expect(answerCall[1].headers.Authorization).toBe("Bearer test-token");
    expect(JSON.parse(answerCall[1].body)).not.toHaveProperty("user_id");
});

test("AI assistant improves the title and details for review", async () => {
    localStorage.setItem("user", JSON.stringify({ id: 4, username: "Tester", token: "test-token" }));
    global.fetch = jest.fn((url, options = {}) => {
        if (String(url).includes("/api/topics")) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve(topics) });
        }
        if (String(url).includes("/api/ai/improve-question")) {
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                    title: "How can communities improve access to clean water?",
                    description: "What practical approaches have helped communities improve reliable access to clean water?",
                }),
            });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve(questions) });
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Ask question" }));
    await screen.findByRole("option", { name: /Climate Change/ });
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "how get clean water??" } });
    fireEvent.change(screen.getByLabelText(/Details/), { target: { value: "need ideas" } });
    fireEvent.click(screen.getByRole("button", { name: "✦ Improve with AI" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Question improved");
    expect(screen.getByLabelText(/Title/)).toHaveValue("How can communities improve access to clean water?");
    expect(screen.getByLabelText(/Details/)).toHaveValue(
        "What practical approaches have helped communities improve reliable access to clean water?"
    );
    const aiCall = global.fetch.mock.calls.find(([url]) => String(url).includes("/api/ai/improve-question"));
    expect(JSON.parse(aiCall[1].body)).toMatchObject({ title: "how get clean water??", description: "need ideas" });
    expect(aiCall[1].headers.Authorization).toBe("Bearer test-token");
});
